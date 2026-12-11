package api

import (
	"net/http"
	"sort"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/poppyszn/helmsman/internal/health"
	"github.com/poppyszn/helmsman/internal/store"
)

type windowView struct {
	// UptimePct is the share of health probes that answered; null when there are none.
	UptimePct     *float64 `json:"uptime_pct"`
	Checks        int      `json:"checks"`
	Incidents     int      `json:"incidents"`
	DowntimeS     int64    `json:"downtime_s"`
	LongestS      int64    `json:"longest_outage_s"`
	MeanRecoveryS int64    `json:"mean_recovery_s"`
	AvgLatencyMS  int      `json:"avg_latency_ms"`
	MaxLatencyMS  int      `json:"max_latency_ms"`
	ErrorLines    int      `json:"errors"`
	WarningLines  int      `json:"warnings"`
	ErrorsPerHour float64  `json:"errors_per_hour"`
}

type incidentView struct {
	StartedAt time.Time  `json:"started_at"`
	EndedAt   *time.Time `json:"ended_at"`
	DurationS int64      `json:"duration_s"`
	HTTPCode  int        `json:"http_code"`
}

type certView struct {
	Host      string     `json:"host"`
	Issuer    string     `json:"issuer"`
	Subject   string     `json:"subject"`
	NotAfter  *time.Time `json:"not_after"`
	DaysLeft  int        `json:"days_left"`
	State     string     `json:"state"` // ok | warn | soon | expired | problem
	Problem   string     `json:"problem"`
	CheckedAt time.Time  `json:"checked_at"`
}

type errorsView struct {
	Enabled bool                `json:"enabled"`
	Hourly  []store.ErrorBucket `json:"hourly"`
	Daily   []store.ErrorBucket `json:"daily"`
	Sampled bool                `json:"sampled"`
	Alert   int                 `json:"alert"`
}

type monitoringView struct {
	Configured bool                  `json:"configured"`
	Windows    map[string]windowView `json:"windows"`
	Hourly     []store.Bucket        `json:"hourly"`
	Daily      []store.Bucket        `json:"daily"`
	Incidents  []incidentView        `json:"incidents"`
	Cert       *certView             `json:"cert"`
	Errors     errorsView            `json:"errors"`
}

var monitoringWindows = []struct {
	name string
	d    time.Duration
}{{"24h", 24 * time.Hour}, {"7d", 7 * 24 * time.Hour}, {"30d", 30 * 24 * time.Hour}}

func fillUptime(in []store.Bucket, from time.Time, n int, step time.Duration) []store.Bucket {
	by := map[int64]store.Bucket{}
	for _, b := range in {
		by[b.At.Unix()] = b
	}
	out := make([]store.Bucket, 0, n)
	for i := 0; i < n; i++ {
		t := from.Add(time.Duration(i) * step)
		if b, ok := by[t.Unix()]; ok {
			out = append(out, b)
		} else {
			out = append(out, store.Bucket{At: t})
		}
	}
	return out
}

func fillErrors(in []store.ErrorBucket, from time.Time, n int, step time.Duration) []store.ErrorBucket {
	by := map[int64]store.ErrorBucket{}
	for _, b := range in {
		by[b.At.Unix()] = b
	}
	out := make([]store.ErrorBucket, 0, n)
	for i := 0; i < n; i++ {
		t := from.Add(time.Duration(i) * step)
		if b, ok := by[t.Unix()]; ok {
			out = append(out, b)
		} else {
			out = append(out, store.ErrorBucket{At: t})
		}
	}
	return out
}

// overlap is how long [start,end] lies inside the window that began at from and ends at now.
func overlap(start time.Time, end *time.Time, from, now time.Time) time.Duration {
	e := now
	if end != nil {
		e = *end
	}
	if start.Before(from) {
		start = from
	}
	if e.Before(start) {
		return 0
	}
	return e.Sub(start)
}

// handleMonitoring answers "how has it been doing": uptime for 24 hours, 7 and 30 days, outages, the TLS
// certificate and error counts. Counts and times only; messages are in handleErrors (logs.view).
func (s *Server) handleMonitoring(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	e, err := s.Store.EnvByName(ctx, chi.URLParam(r, "app"), chi.URLParam(r, "env"))
	if err != nil {
		writeErr(w, http.StatusNotFound, "not found")
		return
	}
	spec := parseSpec(e.Spec)
	now := time.Now()
	v := monitoringView{Configured: spec.Health.URL != "", Windows: map[string]windowView{}}

	hourFrom := now.Add(-23 * time.Hour).Truncate(time.Hour)
	dayFrom := now.UTC().Truncate(24 * time.Hour).Add(-29 * 24 * time.Hour)
	incs, err := s.Store.IncidentsSince(ctx, e.ID, now.Add(-30*24*time.Hour), 500)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "internal error")
		return
	}
	hours, err1 := s.Store.UptimeSeries(ctx, e.ID, hourFrom, "hour")
	days, err2 := s.Store.UptimeSeries(ctx, e.ID, dayFrom, "day")
	if err1 != nil || err2 != nil {
		writeErr(w, http.StatusInternalServerError, "internal error")
		return
	}
	v.Hourly = fillUptime(hours, hourFrom, 24, time.Hour)
	v.Daily = fillUptime(days, dayFrom, 30, 24*time.Hour)

	for _, win := range monitoringWindows {
		from := now.Add(-win.d)
		t, err := s.Store.UptimeTotalsSince(ctx, e.ID, from.Truncate(time.Hour))
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "internal error")
			return
		}
		wv := windowView{Checks: t.Total, AvgLatencyMS: t.LatencyAvg, MaxLatencyMS: t.LatencyMax}
		if p := t.Percent(); p >= 0 {
			wv.UptimePct = &p
		}
		var closed, closedSum int64
		for _, in := range incs {
			d := overlap(in.StartedAt, in.EndedAt, from, now)
			if d == 0 && (in.EndedAt != nil && in.EndedAt.Before(from)) {
				continue
			}
			wv.Incidents++
			secs := int64(d.Seconds())
			wv.DowntimeS += secs
			wv.LongestS = max(wv.LongestS, secs)
			if in.EndedAt != nil {
				closed++
				closedSum += int64(in.EndedAt.Sub(in.StartedAt).Seconds())
			}
		}
		if closed > 0 {
			wv.MeanRecoveryS = closedSum / closed
		}
		if spec.Monitor.Errors {
			wv.ErrorLines, wv.WarningLines, _ = s.Store.ErrorTotal(ctx, e.ID, from.Truncate(time.Hour))
			wv.ErrorsPerHour = float64(wv.ErrorLines) / win.d.Hours()
		}
		v.Windows[win.name] = wv
	}

	for i, in := range incs {
		if i >= 10 {
			break
		}
		end := now
		if in.EndedAt != nil {
			end = *in.EndedAt
		}
		v.Incidents = append(v.Incidents, incidentView{StartedAt: in.StartedAt, EndedAt: in.EndedAt, DurationS: int64(end.Sub(in.StartedAt).Seconds()), HTTPCode: in.HTTPCode})
	}
	if v.Incidents == nil {
		v.Incidents = []incidentView{}
	}

	if c, err := s.Store.CertFor(ctx, e.ID); err == nil && c != nil && health.CertURL(spec) != "" {
		v.Cert = &certView{Host: c.Host, Issuer: c.Issuer, Subject: c.Subject, NotAfter: c.NotAfter, DaysLeft: health.DaysLeft(c, now),
			State: health.CertState(c, now), Problem: c.Problem, CheckedAt: c.CheckedAt}
	}

	alert := spec.Monitor.ErrorAlert
	if alert <= 0 {
		alert = 20
	}
	v.Errors = errorsView{Enabled: spec.Monitor.Errors, Alert: alert, Hourly: []store.ErrorBucket{}, Daily: []store.ErrorBucket{}}
	if spec.Monitor.Errors {
		eh, sampled, err1 := s.Store.ErrorSeries(ctx, e.ID, hourFrom, "hour")
		ed, sampled2, err2 := s.Store.ErrorSeries(ctx, e.ID, dayFrom, "day")
		if err1 == nil && err2 == nil {
			v.Errors.Hourly = fillErrors(eh, hourFrom, 24, time.Hour)
			v.Errors.Daily = fillErrors(ed, dayFrom, 30, 24*time.Hour)
			v.Errors.Sampled = sampled || sampled2
		}
	}
	writeJSON(w, http.StatusOK, v)
}

type errorGroupsView struct {
	Enabled bool               `json:"enabled"`
	Range   string             `json:"range"`
	Groups  []store.ErrorGroup `json:"groups"`
}

// handleErrors lists the most repeated errors of an environment as masked messages. It needs logs.view
// because a message, even masked, comes from the logs.
func (s *Server) handleErrors(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	e, err := s.Store.EnvByName(ctx, chi.URLParam(r, "app"), chi.URLParam(r, "env"))
	if err != nil {
		writeErr(w, http.StatusNotFound, "not found")
		return
	}
	spec := parseSpec(e.Spec)
	rng := r.URL.Query().Get("range")
	d := map[string]time.Duration{"24h": 24 * time.Hour, "7d": 7 * 24 * time.Hour, "30d": 30 * 24 * time.Hour}[rng]
	if d == 0 {
		rng, d = "24h", 24*time.Hour
	}
	out := errorGroupsView{Enabled: spec.Monitor.Errors, Range: rng, Groups: []store.ErrorGroup{}}
	if spec.Monitor.Errors {
		g, err := s.Store.TopErrorGroups(ctx, e.ID, time.Now().Add(-d), 20)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "internal error")
			return
		}
		sort.SliceStable(g, func(i, j int) bool { return g[i].Seen > g[j].Seen })
		out.Groups = g
	}
	writeJSON(w, http.StatusOK, out)
}
