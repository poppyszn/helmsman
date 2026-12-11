package errmon

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"github.com/poppyszn/helmsman/internal/agenthub"
	"github.com/poppyszn/helmsman/internal/catalog"
	"github.com/poppyszn/helmsman/internal/notify"
	"github.com/poppyszn/helmsman/internal/store"
	"github.com/poppyszn/helmsman/pkg/protocol"
)

const (
	// Interval between looks at each environment's logs.
	Interval = time.Minute
	// maxCatchUp is how far back a scan goes after the scanner or the agent was away.
	maxCatchUp = 15 * time.Minute
	// firstLook is how far back the very first scan goes.
	firstLook = 5 * time.Minute
	// scanLines is the most lines read per look. A busier service is counted as a sample (flagged in the UI).
	scanLines = protocol.MaxTail
	// AlertWindow is the span an error spike is measured over.
	AlertWindow = 5 * time.Minute
	// DefaultAlert is the number of errors in AlertWindow that raises an alert when the catalog sets none.
	DefaultAlert = 20
)

// Scanner counts errors for every environment that turns monitoring on in the catalog.
type Scanner struct {
	St     *store.Store
	Logs   agenthub.LogSource
	Notify *notify.Service
	Log    *slog.Logger

	mu     sync.Mutex
	recent map[int64][]hit // per environment: errors seen in the last AlertWindow
}

type hit struct {
	at time.Time
	n  int
}

// Run scans every Interval until ctx ends.
func (s *Scanner) Run(ctx context.Context) {
	t := time.NewTicker(Interval)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			s.Round(ctx)
		}
	}
}

// Round makes one pass over every monitored environment.
func (s *Scanner) Round(ctx context.Context) {
	apps, err := s.St.ListApps(ctx)
	if err != nil {
		return
	}
	sem := make(chan struct{}, 4)
	var wg sync.WaitGroup
	for _, a := range apps {
		for _, e := range a.Envs {
			var spec catalog.Env
			if json.Unmarshal(e.Spec, &spec) != nil || !spec.Monitor.Errors {
				continue
			}
			wg.Add(1)
			sem <- struct{}{}
			go func() {
				defer wg.Done()
				defer func() { <-sem }()
				s.scan(ctx, a, e, spec)
			}()
		}
	}
	wg.Wait()
}

// Count is what one batch of lines adds up to.
type Count struct {
	Errors, Warnings int
	Groups           map[string]*Group
}

// Group is one masked message in a batch.
type Group struct {
	N           int
	First, Last time.Time
}

// Tally classifies lines newer than after and groups the errors.
func Tally(lines []protocol.LogLine, after time.Time) (Count, time.Time) {
	c := Count{Groups: map[string]*Group{}}
	newest := after
	for _, l := range lines {
		if l.Marker || !l.TS.After(after) {
			continue
		}
		if l.TS.After(newest) {
			newest = l.TS
		}
		switch Classify(l.Text) {
		case LevelError:
			c.Errors++
			fp := Fingerprint(l.Text)
			if fp == "" {
				continue
			}
			g := c.Groups[fp]
			if g == nil {
				g = &Group{First: l.TS}
				c.Groups[fp] = g
			}
			g.N++
			g.Last = l.TS
		case LevelWarn:
			c.Warnings++
		}
	}
	return c, newest
}

func (s *Scanner) scan(ctx context.Context, a store.AppRow, e store.EnvRow, spec catalog.Env) {
	now := time.Now()
	from, err := s.St.ScannedTo(ctx, e.ID)
	if err != nil {
		return
	}
	switch {
	case from.IsZero():
		from = now.Add(-firstLook)
	case now.Sub(from) > maxCatchUp:
		from = now.Add(-maxCatchUp)
	}
	tctx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	lines, err := s.Logs.Range(tctx, agenthub.Target{AgentID: e.Agent, Selector: protocol.Selector{
		ComposeProject: spec.Container.ComposeProject, Service: spec.Container.Service}}, from, scanLines)
	if err != nil && len(lines) == 0 {
		return // agent offline, container missing or logs unavailable: look again next time
	}
	c, newest := Tally(lines, from)
	sampled := len(lines) >= scanLines
	if c.Errors > 0 || c.Warnings > 0 {
		if err := s.St.AddErrorCounts(ctx, e.ID, now, c.Errors, c.Warnings, sampled); err != nil {
			s.Log.Error("errmon: counts", "err", err)
			return
		}
		for fp, g := range c.Groups {
			if err := s.St.AddErrorGroup(ctx, e.ID, fp, g.N, g.First, g.Last); err != nil {
				s.Log.Error("errmon: group", "err", err)
			}
		}
	}
	// Move the mark only as far as the newest line seen, or to now when nothing new came, so a line that
	// arrives late is not skipped. Lines at the mark itself are skipped on the next look (After, not equal).
	if newest.Equal(from) {
		newest = now
	}
	if err := s.St.SetScannedTo(ctx, e.ID, newest); err != nil {
		s.Log.Error("errmon: mark", "err", err)
	}
	s.alert(ctx, a, e, spec, c.Errors, now)
}

// alert raises env.error_spike when the last AlertWindow holds at least the threshold of errors, once per
// spike. The first time an environment is seen it only records its state.
func (s *Scanner) alert(ctx context.Context, a store.AppRow, e store.EnvRow, spec catalog.Env, errs int, now time.Time) {
	s.mu.Lock()
	if s.recent == nil {
		s.recent = map[int64][]hit{}
	}
	h := append(s.recent[e.ID], hit{now, errs})
	cut := now.Add(-AlertWindow)
	keep := h[:0]
	total := 0
	for _, x := range h {
		if x.at.After(cut) {
			keep = append(keep, x)
			total += x.n
		}
	}
	s.recent[e.ID] = keep
	s.mu.Unlock()

	if s.Notify == nil {
		return
	}
	limit := spec.Monitor.ErrorAlert
	if limit <= 0 {
		limit = DefaultAlert
	}
	state := "ok"
	if total >= limit {
		state = "spike"
	}
	key := "errspike:" + a.ID + "/" + e.Env
	cur, known := s.Notify.State(ctx, key)
	if known && cur == state {
		return
	}
	s.Notify.SetState(ctx, key, state)
	if !known || state != "spike" {
		return
	}
	where := a.ID + " / " + e.Env
	s.Notify.Emit(ctx, notify.Event{
		Type: notify.EnvErrorSpike, App: a.ID, Env: e.Env, Tier: e.Tier,
		Title:   where + " is logging many errors",
		Message: fmt.Sprintf("%d error lines in the last %d minutes (the alert level is %d).", total, int(AlertWindow.Minutes()), limit),
		Path:    "/apps/" + a.ID + "/" + e.Env + "/monitoring",
		Details: map[string]string{"environment": where, "errors": fmt.Sprint(total), "window": fmt.Sprintf("%d minutes", int(AlertWindow.Minutes()))},
		Key:     fmt.Sprintf("%s:%s/%s:%d", notify.EnvErrorSpike, a.ID, e.Env, now.Unix()/600),
	})
}
