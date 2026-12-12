# Catalog reference

`catalog/apps.yaml` lives in git and is reviewed in pull requests. The server loads it at startup, every 30 seconds when the file changes, and on **Admin > Catalog > Reload now**.

## Invalid catalogs

A reload is all or nothing. On bad YAML, unknown fields, duplicate ids, or an agent that is not registered, the reload is rejected, the **last good catalog stays active**, and the error is shown on the admin Catalog page and written to the audit log. The server never refuses to start because of the catalog.

Apps or environments removed from the file are soft-deleted: hidden from everyone, history kept, actions refused. Adding them back restores them.

## Fields

```yaml
version: 1                      # must be 1
apps:
  - id: billing-api             # lowercase slug, unique, used in RBAC bindings
    name: Billing API
    repo: acme-org/billing-api  # owner/repo; the owner selects the GitHub App installation
    environments:
      - env: staging            # lowercase slug, unique per app. "*" is reserved for bindings
        tier: nonprod           # nonprod | prod
        agent: staging-app-01   # must already exist in the IDP (created by an admin in M2)
        container:
          compose_project: billing   # matched by compose labels, never by container id
          service: api
        url: https://staging-billing.example.com
        health:
          url: https://staging-billing.example.com/health
          via: server           # server | agent (use agent for private URLs)
          tls_skip_verify: false
        workflows:
          deploy: deploy.yml    # optional
          migrate: migrate.yml  # handles both migrate and seed
        github_environment: staging
        runner: github          # github (default), agent (on the host, see below) or none (no migrations or seeds)
        allow_seed: true        # default: true for nonprod, false for prod
        require_approval: false # default false; true makes runs wait for a second person
        monitor: { errors: true, error_alert: 20 }  # optional: count errors in the logs, see monitoring.md
```

## Running migrations and seeds on the host

With `runner: agent` the Run migrations and Run seed buttons do not use GitHub Actions. The server asks the environment's agent to run a job, and the agent runs the command written in its own `agent.yaml` (see [agent-install.md](agent-install.md)). Use it when migrations are not a GitHub workflow, for example a plain Docker host, or a GitOps setup where the workflow does not fit.

```yaml
      - env: staging
        agent: staging-app-01
        runner: agent
        container: { compose_project: billing, service: api }
        # workflows.migrate and github_environment are not needed
```

Everything around a run is the same as for GitHub runs: the permission on the environment, `allow_seed`, `require_approval` and a second person for production seeds, one active run per environment, the audit entries and the run log (the output of the job, newest 256 KB). A run on the host cannot be cancelled from the portal, and if the server restarts while one runs its result is shown as `unknown`.

## Apps with nothing to migrate

A frontend or a static site has no migrations or seeds. Set `runner: none` on its environments: the Runs tab is hidden, the run buttons are off, the server refuses the requests, and `workflows.migrate` and `github_environment` are not needed. The Deployments tab is unaffected (it uses `workflows.deploy`).

## Quick links

`links` adds shortcuts to the app page, next to an automatic link to the repository. Put them on the app to show them on every environment, and on an environment for that one only (the app's come first). At most 10 each, a name of 1 to 40 characters and an http(s) address.

```yaml
apps:
  - id: billing-api
    links:
      - { name: Runbook, url: https://wiki.example.com/billing }
    environments:
      - env: staging
        links:
          - { name: Grafana, url: https://grafana.example.com/d/billing-staging }
```

## Tags and organizations

`tags` on an app (and on an environment, which adds to the app's) label it for the filter on the Apps page: lowercase letters, digits, dots, dashes and underscores, up to 30 characters and 20 tags. Environment names work as tags too, so `prod` and `develop` filter without being declared.

```yaml
apps:
  - id: billing-api
    tags: [api, payments]
```

The **organization** of an app is the owner of its `repo`. When the apps you can see belong to more than one organization, the Apps page shows an **Organization** switch (and remembers your choice in this browser). To bring in another GitHub organization: add it to `IDP_ALLOWED_ORGS` so its members can sign in, install the GitHub App on it (or create one there) for migrations and deployments, and add its apps to the catalog with their `repo: <org>/<repo>`. Role bindings are by app and environment, so access in one organization never carries over to another.

## Approval

Migrations and seeds start at once for anyone with the permission on that environment. To make runs on an environment wait for a second person with `action.approve` first (a requester can never approve their own run), set `require_approval: true` on it:

```yaml
      - env: prod
        tier: prod
        require_approval: true
```

Approval is off unless you set it. Whatever you choose, a run still needs the permission on that exact environment (a wildcard `env: *` binding never reaches production), seeds stay refused when `allow_seed` is false, only one run can be active per environment, and every run is audited, including whether approval was required. The control that stops someone running a workflow outside Helmsman is the GitHub environment's protection rules (required reviewers on the environment the workflow deploys to); Helmsman shows such a run as waiting for GitHub approval.

## Tiers and access

`tier: prod` environments are only reachable through bindings that name the env explicitly (for example `env: prod`). A binding with `env: *` covers non-production environments only; `env: **` is the explicit "all environments, production included" value. Seeding production is held by site admins whichever you choose. Site admins (the `is_admin` flag) can see everything.

`allow_seed: false` refuses seeds for that environment even for admins.

Seeding a production environment is also never available through a role: `action.seed` on a `tier: prod` environment is held only by site admins, so a `developer` bound to production can run migrations but not seeds, whatever `allow_seed` says. A site admin can seed production only where `allow_seed: true`.

## Agents must exist first

Catalog validation rejects an environment whose `agent` is not registered. Create the agent first under **Agents** in the UI (see [agent-install.md](agent-install.md)); `make seed-dev` registers `dev-agent` for the local stack. Revoking an agent does not change environments that already use it, but a catalog reload that still references it is rejected.

## Health checks

`health.via: server` probes from the IDP host. `via: agent` probes from the app server through its agent, for URLs only that host can reach. The agent only probes URLs listed under `health_urls` in its own `agent.yaml`, and the URL must match exactly. A response below 400 within 2 s is healthy, slower is degraded, and two failures in a row mean down.

## Workflows

`workflows.migrate` is required. Migrations and seeds both run it, with the input `command` set to `migrate` or `seed`. `workflows.deploy` is optional. When it is set, the Deployments tab lists its recent runs and shows a badge if the latest successful deploy commit differs from the running image revision (the `org.opencontainers.image.revision` label). `github_environment` is passed as the workflow's `environment` input. Both workflows must exist in `.github/workflows` and the migrate workflow must have a `workflow_dispatch` trigger, or actions for that repository are disabled. See `examples/workflows/migrate.yml` for the inputs and the `run-name` that Helmsman uses to find its run.
