# Monitoring

The Monitoring tab of an environment shows how it has been doing: uptime, response time, outages, the TLS certificate and, when you turn it on, errors. The Overview tab shows the 30 day uptime and the last day of errors for every environment side by side.

## Uptime and response time

- Every health probe (every 30 seconds) counts as up or down. Uptime is the share that answered, for the last 24 hours, 7 days and 30 days.
- Probes are kept as hourly totals, so 30 days cost a few hundred rows per environment. The totals are pruned after 35 days.
- Time when the host agent was offline is not counted, so an agent outage does not look like an outage of the app.
- An outage opens on the second failed probe in a row (the same rule as the status) and closes on the first good one. The Monitoring tab lists the latest outages with their length and HTTP code.

## TLS certificate

The certificate of an `https` environment URL is read twice a day, and on the first look after the catalog changes. The Monitoring tab and the Apps list show the days left. A certificate that is invalid, for the wrong name or within 14 days of expiry raises the `cert.expiring` notification once per certificate.

Only public addresses are read: the server does not open connections to loopback, private or link-local addresses for this.

## Errors

Error counting is off until you set it in the catalog, because it reads container logs through the agent:

```yaml
environments:
  - env: prod
    monitor:
      errors: true      # count error and warning lines
      error_alert: 20   # errors in 5 minutes that raise env.error_spike (default 20)
```

Every minute the server asks the agent for the lines logged since the last look. The agent's own allow list still applies. Lines are classified as errors or warnings (JSON and key=value levels, `ERROR` and `WARN` words, panics, stack traces and 5xx access lines), counted per hour and grouped by a masked message (numbers, ids and addresses replaced, for example `user <n> not found`).

What is stored: counts per hour, and per group the masked message, how often and when it was last seen. Raw log lines are never stored, never written to the audit log and never sent in a notification. The tab says when a busy service was counted as a sample.

An error spike sends the `env.error_spike` notification with the count only.

## Notifications

Two events in the Monitoring group of the notification channels: **An environment is logging many errors** and **A TLS certificate is about to expire (or is invalid)**. Both are on by default for new channels. Scopes (apps, environments, tier) work as for every other event, see [notifications.md](notifications.md).

## Permissions

| What | Permission |
|---|---|
| Uptime, outages, certificate | `app.view` on the environment |
| Error counts and groups | `logs.view` on the environment, because they come from its logs |
