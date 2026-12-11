-- +goose Up
-- Monitoring history: uptime rollups and incidents, TLS certificates, and error counts.
-- Raw probes (health_checks) are still pruned after 24 hours; these tables keep the shape of the past.

-- One row per environment and hour: how many probes answered, how many were slow or failed, and latency.
CREATE TABLE health_rollups (
    app_env_id  BIGINT NOT NULL REFERENCES app_envs(id),
    bucket      TIMESTAMPTZ NOT NULL,
    total       INT NOT NULL DEFAULT 0,
    ok          INT NOT NULL DEFAULT 0,
    slow        INT NOT NULL DEFAULT 0,
    fail        INT NOT NULL DEFAULT 0,
    latency_sum BIGINT NOT NULL DEFAULT 0,
    latency_max INT NOT NULL DEFAULT 0,
    PRIMARY KEY (app_env_id, bucket)
);

-- An incident is a stretch of failed probes: it opens on the second failure in a row (the same rule that
-- turns an environment down) and closes on the first probe that answers.
CREATE TABLE incidents (
    id         BIGSERIAL PRIMARY KEY,
    app_env_id BIGINT NOT NULL REFERENCES app_envs(id),
    started_at TIMESTAMPTZ NOT NULL,
    ended_at   TIMESTAMPTZ,
    http_code  INT
);
CREATE INDEX incidents_env_idx ON incidents(app_env_id, started_at DESC);
CREATE UNIQUE INDEX incidents_one_open ON incidents(app_env_id) WHERE ended_at IS NULL;

-- The certificate a public https URL presents, read by the server twice a day.
CREATE TABLE tls_certs (
    app_env_id BIGINT PRIMARY KEY REFERENCES app_envs(id),
    host       TEXT NOT NULL,
    not_before TIMESTAMPTZ,
    not_after  TIMESTAMPTZ,
    issuer     TEXT NOT NULL DEFAULT '',
    subject    TEXT NOT NULL DEFAULT '',
    problem    TEXT NOT NULL DEFAULT '',
    checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Error and warning lines seen in an environment's container logs, per hour. Counts only.
CREATE TABLE error_counts (
    app_env_id BIGINT NOT NULL REFERENCES app_envs(id),
    bucket     TIMESTAMPTZ NOT NULL,
    errors     INT NOT NULL DEFAULT 0,
    warnings   INT NOT NULL DEFAULT 0,
    sampled    BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (app_env_id, bucket)
);

-- Repeated errors grouped by a masked message (numbers, ids and tokens removed), counted per day. Never the raw line.
CREATE TABLE error_groups (
    app_env_id  BIGINT NOT NULL REFERENCES app_envs(id),
    fingerprint TEXT NOT NULL,
    day         DATE NOT NULL,
    first_seen  TIMESTAMPTZ NOT NULL,
    last_seen   TIMESTAMPTZ NOT NULL,
    seen        BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (app_env_id, fingerprint, day)
);
CREATE INDEX error_groups_day_idx ON error_groups(app_env_id, day DESC);

-- Where the log scanner stopped, so a restart neither skips nor double counts.
CREATE TABLE error_scan (
    app_env_id BIGINT PRIMARY KEY REFERENCES app_envs(id),
    scanned_to TIMESTAMPTZ NOT NULL
);

-- +goose Down
DROP TABLE error_scan, error_groups, error_counts, tls_certs, incidents, health_rollups;
