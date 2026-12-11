package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// Rollups keep the shape of the past after raw probes are pruned: one row per environment and hour.

// Bucket is one point of an uptime or error series.
type Bucket struct {
	At         time.Time `json:"t"`
	Total      int       `json:"total"`
	OK         int       `json:"ok"`
	Slow       int       `json:"slow"`
	Fail       int       `json:"fail"`
	LatencyAvg int       `json:"latency_avg_ms"`
	LatencyMax int       `json:"latency_max_ms"`
}

// UptimeTotals is a window of rollups added up.
type UptimeTotals struct {
	Total      int
	OK         int
	Slow       int
	Fail       int
	LatencyAvg int
	LatencyMax int
}

// Percent is the share of probes that answered (slow answers count as up). It is -1 when nothing was probed.
func (u UptimeTotals) Percent() float64 {
	if u.Total == 0 {
		return -1
	}
	return float64(u.OK+u.Slow) / float64(u.Total) * 100
}

func (s *Store) rollup(ctx context.Context, envID int64, status string, latencyMS int, at time.Time) error {
	var ok, slow, fail int
	switch status {
	case "ok":
		ok = 1
	case "slow":
		slow = 1
	default:
		fail = 1
	}
	_, err := s.Pool.Exec(ctx, `INSERT INTO health_rollups (app_env_id, bucket, total, ok, slow, fail, latency_sum, latency_max)
		VALUES ($1, date_trunc('hour', $2::timestamptz), 1, $3, $4, $5, $6::int, $6::int)
		ON CONFLICT (app_env_id, bucket) DO UPDATE SET total = health_rollups.total + 1,
			ok = health_rollups.ok + $3, slow = health_rollups.slow + $4, fail = health_rollups.fail + $5,
			latency_sum = health_rollups.latency_sum + $6::int, latency_max = GREATEST(health_rollups.latency_max, $6::int)`,
		envID, at, ok, slow, fail, latencyMS)
	return err
}

// UptimeTotalsSince adds up the rollups from since until now.
func (s *Store) UptimeTotalsSince(ctx context.Context, envID int64, since time.Time) (UptimeTotals, error) {
	var u UptimeTotals
	var sum int64
	err := s.Pool.QueryRow(ctx, `SELECT COALESCE(sum(total),0), COALESCE(sum(ok),0), COALESCE(sum(slow),0), COALESCE(sum(fail),0),
		COALESCE(sum(latency_sum),0), COALESCE(max(latency_max),0) FROM health_rollups WHERE app_env_id=$1 AND bucket >= $2`,
		envID, since).Scan(&u.Total, &u.OK, &u.Slow, &u.Fail, &sum, &u.LatencyMax)
	if err != nil {
		return u, err
	}
	if u.Total > 0 {
		u.LatencyAvg = int(sum / int64(u.Total))
	}
	return u, nil
}

// UptimeSeries returns buckets from since, oldest first. unit is "hour" or "day" (UTC).
func (s *Store) UptimeSeries(ctx context.Context, envID int64, since time.Time, unit string) ([]Bucket, error) {
	if unit != "day" {
		unit = "hour"
	}
	rows, err := s.Pool.Query(ctx, `SELECT date_trunc($3, bucket) AS b, sum(total), sum(ok), sum(slow), sum(fail), sum(latency_sum), max(latency_max)
		FROM health_rollups WHERE app_env_id=$1 AND bucket >= $2 GROUP BY b ORDER BY b`, envID, since, unit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Bucket{}
	for rows.Next() {
		var b Bucket
		var sum int64
		if err := rows.Scan(&b.At, &b.Total, &b.OK, &b.Slow, &b.Fail, &sum, &b.LatencyMax); err != nil {
			return nil, err
		}
		if b.Total > 0 {
			b.LatencyAvg = int(sum / int64(b.Total))
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

// Incident is a stretch of failed probes.
type Incident struct {
	ID        int64      `json:"id"`
	StartedAt time.Time  `json:"started_at"`
	EndedAt   *time.Time `json:"ended_at"`
	HTTPCode  int        `json:"http_code"`
}

// TrackIncident opens an incident on the second failed probe in a row and closes it on the first answer.
// Call it right after AddHealth.
func (s *Store) TrackIncident(ctx context.Context, envID int64, status string, code int) error {
	if status == "fail" {
		probes, err := s.RecentHealth(ctx, envID, 2)
		if err != nil || len(probes) < 2 || probes[1].Status != "fail" {
			return err
		}
		_, err = s.Pool.Exec(ctx, `INSERT INTO incidents (app_env_id, started_at, http_code) VALUES ($1,$2,$3)
			ON CONFLICT (app_env_id) WHERE ended_at IS NULL DO NOTHING`, envID, probes[1].CheckedAt, code)
		return err
	}
	_, err := s.Pool.Exec(ctx, `UPDATE incidents SET ended_at = now() WHERE app_env_id=$1 AND ended_at IS NULL`, envID)
	return err
}

// IncidentsSince lists incidents that started in the window, newest first.
func (s *Store) IncidentsSince(ctx context.Context, envID int64, since time.Time, limit int) ([]Incident, error) {
	rows, err := s.Pool.Query(ctx, `SELECT id, started_at, ended_at, COALESCE(http_code,0) FROM incidents
		WHERE app_env_id=$1 AND (started_at >= $2 OR ended_at IS NULL OR ended_at >= $2) ORDER BY started_at DESC LIMIT $3`, envID, since, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Incident{}
	for rows.Next() {
		var i Incident
		if err := rows.Scan(&i.ID, &i.StartedAt, &i.EndedAt, &i.HTTPCode); err != nil {
			return nil, err
		}
		out = append(out, i)
	}
	return out, rows.Err()
}

// Cert is the certificate a public URL presents.
type Cert struct {
	Host      string     `json:"host"`
	NotBefore *time.Time `json:"not_before"`
	NotAfter  *time.Time `json:"not_after"`
	Issuer    string     `json:"issuer"`
	Subject   string     `json:"subject"`
	// Problem is empty for a valid certificate, otherwise a short reason (expired, hostname mismatch,
	// untrusted, unreachable).
	Problem   string    `json:"problem"`
	CheckedAt time.Time `json:"checked_at"`
}

// SaveCert stores the latest reading for an environment.
func (s *Store) SaveCert(ctx context.Context, envID int64, c Cert) error {
	_, err := s.Pool.Exec(ctx, `INSERT INTO tls_certs (app_env_id, host, not_before, not_after, issuer, subject, problem, checked_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7, now())
		ON CONFLICT (app_env_id) DO UPDATE SET host=$2, not_before=$3, not_after=$4, issuer=$5, subject=$6, problem=$7, checked_at=now()`,
		envID, c.Host, c.NotBefore, c.NotAfter, c.Issuer, c.Subject, c.Problem)
	return err
}

// CertFor returns the stored certificate of an environment, or nil.
func (s *Store) CertFor(ctx context.Context, envID int64) (*Cert, error) {
	var c Cert
	err := s.Pool.QueryRow(ctx, `SELECT host, not_before, not_after, issuer, subject, problem, checked_at FROM tls_certs WHERE app_env_id=$1`, envID).
		Scan(&c.Host, &c.NotBefore, &c.NotAfter, &c.Issuer, &c.Subject, &c.Problem, &c.CheckedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &c, err
}

// ErrorBucket is one hour (or day) of error counts.
type ErrorBucket struct {
	At       time.Time `json:"t"`
	Errors   int       `json:"errors"`
	Warnings int       `json:"warnings"`
}

// AddErrorCounts adds to the hour the scan belongs to.
func (s *Store) AddErrorCounts(ctx context.Context, envID int64, at time.Time, errs, warns int, sampled bool) error {
	_, err := s.Pool.Exec(ctx, `INSERT INTO error_counts (app_env_id, bucket, errors, warnings, sampled)
		VALUES ($1, date_trunc('hour', $2::timestamptz), $3, $4, $5)
		ON CONFLICT (app_env_id, bucket) DO UPDATE SET errors = error_counts.errors + $3, warnings = error_counts.warnings + $4,
			sampled = error_counts.sampled OR $5`, envID, at, errs, warns, sampled)
	return err
}

// ErrorSeries returns error counts from since, oldest first. unit is "hour" or "day" (UTC).
func (s *Store) ErrorSeries(ctx context.Context, envID int64, since time.Time, unit string) ([]ErrorBucket, bool, error) {
	if unit != "day" {
		unit = "hour"
	}
	rows, err := s.Pool.Query(ctx, `SELECT date_trunc($3, bucket) AS b, sum(errors), sum(warnings), bool_or(sampled)
		FROM error_counts WHERE app_env_id=$1 AND bucket >= $2 GROUP BY b ORDER BY b`, envID, since, unit)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	out := []ErrorBucket{}
	sampled := false
	for rows.Next() {
		var b ErrorBucket
		var smp bool
		if err := rows.Scan(&b.At, &b.Errors, &b.Warnings, &smp); err != nil {
			return nil, false, err
		}
		sampled = sampled || smp
		out = append(out, b)
	}
	return out, sampled, rows.Err()
}

// ErrorTotal adds up errors and warnings from since.
func (s *Store) ErrorTotal(ctx context.Context, envID int64, since time.Time) (errs, warns int, err error) {
	err = s.Pool.QueryRow(ctx, `SELECT COALESCE(sum(errors),0), COALESCE(sum(warnings),0) FROM error_counts WHERE app_env_id=$1 AND bucket >= $2`,
		envID, since).Scan(&errs, &warns)
	return
}

// ErrorGroup is a repeated error, by masked message.
type ErrorGroup struct {
	Message   string    `json:"message"`
	Seen      int64     `json:"seen"`
	FirstSeen time.Time `json:"first_seen"`
	LastSeen  time.Time `json:"last_seen"`
}

// AddErrorGroup counts n more of a masked message seen up to last (first is the earliest in this batch).
func (s *Store) AddErrorGroup(ctx context.Context, envID int64, fingerprint string, n int, first, last time.Time) error {
	_, err := s.Pool.Exec(ctx, `INSERT INTO error_groups (app_env_id, fingerprint, day, first_seen, last_seen, seen)
		VALUES ($1,$2,($4::timestamptz AT TIME ZONE 'UTC')::date,$3,$4,$5)
		ON CONFLICT (app_env_id, fingerprint, day) DO UPDATE SET seen = error_groups.seen + $5,
			first_seen = LEAST(error_groups.first_seen, $3), last_seen = GREATEST(error_groups.last_seen, $4)`,
		envID, fingerprint, first, last, n)
	return err
}

// TopErrorGroups returns the most frequent messages seen since the given time.
func (s *Store) TopErrorGroups(ctx context.Context, envID int64, since time.Time, limit int) ([]ErrorGroup, error) {
	rows, err := s.Pool.Query(ctx, `SELECT fingerprint, sum(seen), min(first_seen), max(last_seen) FROM error_groups
		WHERE app_env_id=$1 AND last_seen >= $2 GROUP BY fingerprint ORDER BY sum(seen) DESC, max(last_seen) DESC LIMIT $3`, envID, since, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ErrorGroup{}
	for rows.Next() {
		var g ErrorGroup
		if err := rows.Scan(&g.Message, &g.Seen, &g.FirstSeen, &g.LastSeen); err != nil {
			return nil, err
		}
		out = append(out, g)
	}
	return out, rows.Err()
}

// ScannedTo returns where the log scanner stopped for an environment (zero if never).
func (s *Store) ScannedTo(ctx context.Context, envID int64) (time.Time, error) {
	var t time.Time
	err := s.Pool.QueryRow(ctx, `SELECT scanned_to FROM error_scan WHERE app_env_id=$1`, envID).Scan(&t)
	if errors.Is(err, pgx.ErrNoRows) {
		return time.Time{}, nil
	}
	return t, err
}

// SetScannedTo records the end of the last scan.
func (s *Store) SetScannedTo(ctx context.Context, envID int64, t time.Time) error {
	_, err := s.Pool.Exec(ctx, `INSERT INTO error_scan (app_env_id, scanned_to) VALUES ($1,$2)
		ON CONFLICT (app_env_id) DO UPDATE SET scanned_to=$2`, envID, t)
	return err
}

// Longer retention of the monitoring history.
const RetainMonitoring = 95 * 24 * time.Hour

func (s *Store) pruneMonitoring(ctx context.Context, now time.Time) error {
	cut := now.Add(-RetainMonitoring)
	for _, q := range []string{
		`DELETE FROM health_rollups WHERE bucket < $1`,
		`DELETE FROM incidents WHERE ended_at IS NOT NULL AND ended_at < $1`,
		`DELETE FROM error_counts WHERE bucket < $1`,
		`DELETE FROM error_groups WHERE day < ($1::timestamptz)::date`,
	} {
		if _, err := s.Pool.Exec(ctx, q, cut); err != nil {
			return err
		}
	}
	return nil
}
