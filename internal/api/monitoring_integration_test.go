package api_test

import (
	"context"
	"testing"
	"time"
)

type monitoringResp struct {
	Configured bool `json:"configured"`
	Windows    map[string]struct {
		UptimePct *float64 `json:"uptime_pct"`
		Checks    int      `json:"checks"`
		Incidents int      `json:"incidents"`
	} `json:"windows"`
	Hourly    []struct{ Total int } `json:"hourly"`
	Daily     []struct{ Total int } `json:"daily"`
	Incidents []struct {
		EndedAt *time.Time `json:"ended_at"`
	} `json:"incidents"`
	Errors struct {
		Enabled bool `json:"enabled"`
	} `json:"errors"`
}

func TestMonitoringShowsUptimeOutagesAndHonoursAccess(t *testing.T) {
	r := newRunsEnv(t)
	ctx := context.Background()
	var envID int64
	if err := r.st.Pool.QueryRow(ctx, `SELECT id FROM app_envs WHERE app_id = 'billing-api' AND env = 'staging'`).Scan(&envID); err != nil {
		t.Fatal(err)
	}
	for _, s := range []string{"ok", "ok", "fail", "fail", "ok", "ok"} {
		if err := r.st.AddHealth(ctx, envID, s, 200, 20); err != nil {
			t.Fatal(err)
		}
		if err := r.st.TrackIncident(ctx, envID, s, 200); err != nil {
			t.Fatal(err)
		}
	}
	var m monitoringResp
	if code := r.bob.json("GET", "/api/apps/billing-api/envs/staging/monitoring", nil, &m); code != 200 {
		t.Fatalf("monitoring: %d", code)
	}
	w := m.Windows["30d"]
	if w.UptimePct == nil || *w.UptimePct < 66 || *w.UptimePct > 67 || w.Checks != 6 || w.Incidents != 1 {
		t.Fatalf("30d window: %+v", w)
	}
	if len(m.Hourly) != 24 || len(m.Daily) != 30 {
		t.Fatalf("series must be complete: %d hourly, %d daily", len(m.Hourly), len(m.Daily))
	}
	if len(m.Incidents) != 1 || m.Incidents[0].EndedAt == nil {
		t.Fatalf("incidents: %+v", m.Incidents)
	}
	if m.Errors.Enabled {
		t.Fatal("error counting is opt in")
	}
	// Error messages need logs.view; with counting off the list is empty but the route still works.
	var g struct {
		Enabled bool `json:"enabled"`
		Groups  []any
	}
	if code := r.bob.json("GET", "/api/apps/billing-api/envs/staging/errors", nil, &g); code != 200 || g.Enabled {
		t.Fatalf("errors: %d %+v", code, g)
	}
	// Someone without access gets neither.
	carol := r.client()
	carol.login("carol")
	for _, p := range []string{"monitoring", "errors"} {
		if code := carol.json("GET", "/api/apps/billing-api/envs/staging/"+p, nil, nil); code != 403 {
			t.Fatalf("%s without a binding: %d", p, code)
		}
	}
}
