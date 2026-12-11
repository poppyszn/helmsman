-- +goose Up
-- Migrations and seeds can run on the host through the agent instead of GitHub Actions.
ALTER TABLE action_runs ADD COLUMN runner TEXT NOT NULL DEFAULT 'github';

-- +goose Down
ALTER TABLE action_runs DROP COLUMN runner;
