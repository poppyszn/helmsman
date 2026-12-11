package store_test

import (
	"context"
	"testing"
	"time"
)

func TestMonitoringRollupsIncidentsAndErrors(t *testing.T) {
	owner, app := openBoth(t)
	ctx := context.Background()
	if _, err := owner.Pool.Exec(ctx, `INSERT INTO agents (id, name) VALUES ('a1','a1')`); err != nil {
		t.Fatal(err)
	}
	if _, err := owner.Pool.Exec(ctx, `INSERT INTO apps (id, name, repo, catalog_rev) VALUES ('x','X','o/x','r')`); err != nil {
		t.Fatal(err)
	}
	var envID int64
	if err := owner.Pool.QueryRow(ctx, `INSERT INTO app_envs (app_id, env, tier, agent_id, spec, catalog_rev) VALUES ('x','staging','nonprod','a1','{}','r') RETURNING id`).Scan(&envID); err != nil {
		t.Fatal(err)
	}

	// ok, slow, fail, fail (an incident opens), ok (it closes)
	for _, p := range []struct {
		status string
		code   int
	}{{"ok", 200}, {"slow", 200}, {"fail", 502}, {"fail", 502}, {"ok", 200}} {
		if err := app.AddHealth(ctx, envID, p.status, p.code, 100); err != nil {
			t.Fatal(err)
		}
		if err := app.TrackIncident(ctx, envID, p.status, p.code); err != nil {
			t.Fatal(err)
		}
	}
	tot, err := app.UptimeTotalsSince(ctx, envID, time.Now().Add(-24*time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	if tot.Total != 5 || tot.OK != 2 || tot.Slow != 1 || tot.Fail != 2 || tot.LatencyAvg != 100 {
		t.Fatalf("totals: %+v", tot)
	}
	if p := tot.Percent(); p < 59.9 || p > 60.1 {
		t.Fatalf("uptime percent: %v", p)
	}
	incs, err := app.IncidentsSince(ctx, envID, time.Now().Add(-24*time.Hour), 10)
	if err != nil || len(incs) != 1 || incs[0].EndedAt == nil || incs[0].HTTPCode != 502 {
		t.Fatalf("incidents: %+v %v", incs, err)
	}
	series, err := app.UptimeSeries(ctx, envID, time.Now().Add(-2*time.Hour), "hour")
	if err != nil || len(series) == 0 {
		t.Fatalf("series: %+v %v", series, err)
	}
	var total int
	for _, b := range series {
		total += b.Total
	}
	if total != 5 {
		t.Fatalf("series total: %d", total)
	}

	// One failure alone is not an incident.
	if err := app.AddHealth(ctx, envID, "fail", 500, 1); err != nil {
		t.Fatal(err)
	}
	if err := app.TrackIncident(ctx, envID, "fail", 500); err != nil {
		t.Fatal(err)
	}
	if incs, _ := app.IncidentsSince(ctx, envID, time.Now().Add(-24*time.Hour), 10); len(incs) != 1 {
		t.Fatalf("a single failure opened an incident: %+v", incs)
	}

	// Errors: counts add up within the hour; groups sum per message.
	now := time.Now()
	if err := app.AddErrorCounts(ctx, envID, now, 3, 1, false); err != nil {
		t.Fatal(err)
	}
	if err := app.AddErrorCounts(ctx, envID, now, 2, 0, true); err != nil {
		t.Fatal(err)
	}
	e, w, err := app.ErrorTotal(ctx, envID, now.Add(-2*time.Hour))
	if err != nil || e != 5 || w != 1 {
		t.Fatalf("error totals: %d %d %v", e, w, err)
	}
	if _, sampled, _ := app.ErrorSeries(ctx, envID, now.Add(-2*time.Hour), "hour"); !sampled {
		t.Fatal("sampled flag must stick")
	}
	for _, n := range []int{2, 3} {
		if err := app.AddErrorGroup(ctx, envID, "user <n> not found", n, now.Add(-time.Minute), now); err != nil {
			t.Fatal(err)
		}
	}
	if err := app.AddErrorGroup(ctx, envID, "db down", 1, now, now); err != nil {
		t.Fatal(err)
	}
	g, err := app.TopErrorGroups(ctx, envID, now.Add(-time.Hour), 5)
	if err != nil || len(g) != 2 || g[0].Message != "user <n> not found" || g[0].Seen != 5 {
		t.Fatalf("groups: %+v %v", g, err)
	}

	// The scanner mark survives and moves.
	if z, _ := app.ScannedTo(ctx, envID); !z.IsZero() {
		t.Fatalf("no mark yet: %v", z)
	}
	if err := app.SetScannedTo(ctx, envID, now); err != nil {
		t.Fatal(err)
	}
	if m, _ := app.ScannedTo(ctx, envID); m.IsZero() {
		t.Fatal("mark must be stored")
	}
	// Pruning keeps recent history.
	if err := app.Prune(ctx, now); err != nil {
		t.Fatal(err)
	}
	if tot, _ := app.UptimeTotalsSince(ctx, envID, now.Add(-24*time.Hour)); tot.Total != 6 {
		t.Fatalf("prune removed recent rollups: %+v", tot)
	}
}
