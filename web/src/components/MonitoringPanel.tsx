import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, formatDuration, formatPct, formatTime, type ErrorBucket, type ErrorGroups, type Monitoring, type MonitoringWindow, type UptimeBucket } from "@/lib/api";
import { Segmented } from "@/components/Segmented";
import { certText } from "@/components/CertChip";

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl bg-surface-1 p-5 shadow-[var(--shadow-raised)]">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[13px] font-semibold">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Colour of one uptime bar: grey without probes, green when every probe answered, amber under 100%, red under 99%. */
function barClass(b: UptimeBucket): string {
  if (b.total === 0) return "bg-surface-3";
  const up = ((b.ok + b.slow) / b.total) * 100;
  if (up >= 100) return "bg-healthy";
  return up >= 99 ? "bg-degraded" : "bg-down";
}

function UptimeBars({ buckets, daily, tz }: { buckets: UptimeBucket[]; daily: boolean; tz: string }) {
  const fmt = (iso: string) => (daily ? formatTime(iso, tz).split(",")[0] : formatTime(iso, tz).replace(/:\d\d$/, ""));
  return (
    <div role="img" aria-label={`Uptime for the last ${daily ? "30 days" : "24 hours"}`} className="flex h-10 items-stretch gap-[3px]">
      {buckets.map((b) => (
        <span
          key={b.t}
          title={b.total === 0 ? `${fmt(b.t)}: no probes` : `${fmt(b.t)}: ${formatPct(((b.ok + b.slow) / b.total) * 100)} up, ${b.fail} failed of ${b.total}`}
          className={`min-w-0 flex-1 rounded-[3px] ${barClass(b)}`}
        />
      ))}
    </div>
  );
}

/** Average latency per bucket as a line, scaled to the slowest bucket. */
function LatencyLine({ buckets }: { buckets: UptimeBucket[] }) {
  const pts = buckets.map((b, i) => ({ i, v: b.total > 0 ? b.latency_avg_ms : null }));
  const max = Math.max(1, ...pts.map((p) => p.v ?? 0));
  const w = 600;
  const h = 48;
  const step = w / Math.max(1, buckets.length - 1);
  const segs: string[] = [];
  let cur = "";
  for (const p of pts) {
    if (p.v === null) {
      if (cur) segs.push(cur);
      cur = "";
      continue;
    }
    cur += `${cur ? "L" : "M"}${(p.i * step).toFixed(1)},${(h - 4 - (p.v / max) * (h - 8)).toFixed(1)} `;
  }
  if (cur) segs.push(cur);
  if (segs.length === 0) return <p className="text-xs text-zinc-500">No latency yet.</p>;
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label="Average response time" className="h-12 w-full">
        {segs.map((d, i) => (
          <path key={i} d={d} fill="none" stroke="var(--accent)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <p className="text-xs text-zinc-500">Average response time per bar, up to {max} ms.</p>
    </div>
  );
}

function UptimeCard({ label, w }: { label: string; w: MonitoringWindow | undefined }) {
  const pct = w?.uptime_pct ?? null;
  const tone = pct === null ? "text-zinc-500" : pct >= 99.9 ? "text-fg" : pct >= 99 ? "text-degraded" : "text-down";
  return (
    <div className="rounded-2xl bg-surface-1 p-5 shadow-[var(--shadow-raised)]">
      <p className="text-xs font-medium text-zinc-500">Uptime, last {label}</p>
      <p className={`mt-1 font-mono text-2xl font-semibold tabular-nums tracking-tight ${tone}`}>{formatPct(pct)}</p>
      <p className="mt-1 text-xs text-zinc-500">
        {w && w.checks > 0
          ? `${w.incidents} outage${w.incidents === 1 ? "" : "s"}${w.incidents ? `, longest ${formatDuration(w.longest_outage_s)}` : ""}${w.avg_latency_ms ? `, ${w.avg_latency_ms} ms avg` : ""}`
          : "Waiting for the first probes"}
      </p>
    </div>
  );
}

function ErrorBars({ buckets, daily, tz }: { buckets: ErrorBucket[]; daily: boolean; tz: string }) {
  const max = Math.max(1, ...buckets.map((b) => b.errors));
  return (
    <div role="img" aria-label={`Errors per ${daily ? "day" : "hour"}`} className="flex h-20 items-end gap-[3px]">
      {buckets.map((b) => (
        <span
          key={b.t}
          title={`${daily ? formatTime(b.t, tz).split(",")[0] : formatTime(b.t, tz).replace(/:\d\d$/, "")}: ${b.errors} error${b.errors === 1 ? "" : "s"}, ${b.warnings} warning${b.warnings === 1 ? "" : "s"}`}
          className={`min-w-0 flex-1 rounded-[3px] ${b.errors > 0 ? "bg-down" : "bg-surface-3"}`}
          style={{ height: b.errors > 0 ? `${Math.max(8, (b.errors / max) * 100)}%` : "4px" }}
        />
      ))}
    </div>
  );
}

/** How the environment has been doing: uptime, response time, outages, its certificate and its errors. */
export function MonitoringPanel({ app, env, tz, canLogs }: { app: string; env: string; tz: string; canLogs: boolean }) {
  const [span, setSpan] = useState<"24h" | "30d">("24h");
  const [errRange, setErrRange] = useState<"24h" | "7d" | "30d">("24h");
  const q = useQuery<Monitoring>({ queryKey: ["monitoring", app, env], queryFn: () => api(`/api/apps/${app}/envs/${env}/monitoring`), refetchInterval: 30_000 });
  const groups = useQuery<ErrorGroups>({
    queryKey: ["errors", app, env, errRange],
    queryFn: () => api(`/api/apps/${app}/envs/${env}/errors?range=${errRange}`),
    enabled: canLogs && !!q.data?.errors.enabled,
    refetchInterval: 60_000,
  });

  if (q.isPending) return <p className="text-xs text-zinc-500">Loading</p>;
  if (q.error || !q.data) return <p className="text-xs text-down">Monitoring is unavailable.</p>;
  const m = q.data;
  const buckets = span === "24h" ? m.hourly : m.daily;
  const errBuckets = span === "24h" ? m.errors.hourly : m.errors.daily;

  return (
    <div className="space-y-4">
      {!m.configured && (
        <p className="rounded-lg bg-surface-2 p-3 text-[13px] text-zinc-400">
          This environment has no health URL in the catalog, so uptime is not measured. Add <span className="font-mono">health.url</span> to start.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <UptimeCard label="24 hours" w={m.windows["24h"]} />
        <UptimeCard label="7 days" w={m.windows["7d"]} />
        <UptimeCard label="30 days" w={m.windows["30d"]} />
      </div>

      <Section title="Uptime and response time" aside={<Segmented id="mon-span" label="Chart span" value={span} onChange={setSpan} options={[{ value: "24h", label: "24 hours" }, { value: "30d", label: "30 days" }]} />}>
        <UptimeBars buckets={buckets} daily={span === "30d"} tz={tz} />
        <div className="flex justify-between text-xs text-zinc-500">
          <span>{span === "24h" ? "24 hours ago" : "30 days ago"}</span>
          <span>now</span>
        </div>
        <LatencyLine buckets={buckets} />
        <p className="text-xs text-zinc-500">
          Uptime is the share of health probes (every 30 seconds) that answered. Times when the host agent was offline are not counted.
        </p>
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Outages">
          {m.incidents.length === 0 ? (
            <p className="text-[13px] text-zinc-500">No outages in the last 30 days.</p>
          ) : (
            <ul className="space-y-3">
              {m.incidents.map((i) => (
                <li key={i.started_at} className="flex items-start gap-3">
                  <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${i.ended_at ? "bg-zinc-600" : "bg-down"}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px]">
                      {i.ended_at ? `Down for ${formatDuration(i.duration_s)}` : `Down now, for ${formatDuration(i.duration_s)}`}
                    </p>
                    <p className="text-xs text-zinc-500">
                      {formatTime(i.started_at, tz)}
                      {i.http_code > 0 ? `, HTTP ${i.http_code}` : ", no answer"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="TLS certificate">
          {m.cert ? (
            <dl className="space-y-2 text-[13px]">
              <div className="flex justify-between gap-4">
                <dt className="text-zinc-500">Status</dt>
                <dd className={m.cert.state === "ok" ? "" : m.cert.state === "warn" ? "text-degraded" : "text-down"}>{certText(m.cert)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-zinc-500">Host</dt>
                <dd className="font-mono text-xs">{m.cert.host}</dd>
              </div>
              {m.cert.not_after && (
                <div className="flex justify-between gap-4">
                  <dt className="text-zinc-500">Valid until</dt>
                  <dd>{formatTime(m.cert.not_after, tz).split(",")[0]}</dd>
                </div>
              )}
              {m.cert.issuer && (
                <div className="flex justify-between gap-4">
                  <dt className="text-zinc-500">Issuer</dt>
                  <dd className="truncate">{m.cert.issuer}</dd>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <dt className="text-zinc-500">Last checked</dt>
                <dd>{formatTime(m.cert.checked_at, tz)}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-[13px] text-zinc-500">The public URL is not https, or the certificate has not been read yet (it is read twice a day).</p>
          )}
        </Section>
      </div>

      <Section
        title="Errors"
        aside={
          m.errors.enabled ? (
            <Segmented id="mon-err" label="Error range" value={errRange} onChange={setErrRange} options={[{ value: "24h", label: "24h" }, { value: "7d", label: "7 days" }, { value: "30d", label: "30 days" }]} />
          ) : undefined
        }
      >
        {!m.errors.enabled ? (
          <p className="text-[13px] text-zinc-500">
            Error counting is off for this environment. Turn it on in the catalog with <span className="font-mono">monitor: {"{ errors: true }"}</span>. Helmsman then reads the
            container's logs through the agent once a minute and keeps counts and masked messages, never the lines.
          </p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-zinc-500">Errors, 24 hours</p>
                <p className="font-mono text-xl font-semibold tabular-nums">{m.windows["24h"]?.errors ?? 0}</p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Errors, 7 days</p>
                <p className="font-mono text-xl font-semibold tabular-nums">{m.windows["7d"]?.errors ?? 0}</p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Warnings, 24 hours</p>
                <p className="font-mono text-xl font-semibold tabular-nums">{m.windows["24h"]?.warnings ?? 0}</p>
              </div>
            </div>
            <ErrorBars buckets={errBuckets} daily={span === "30d"} tz={tz} />
            <p className="text-xs text-zinc-500">
              Chart follows the span above. Alert at {m.errors.alert} errors in 5 minutes.
              {m.errors.sampled && " A very chatty service is counted from a sample, so real numbers can be higher."}
            </p>
            {canLogs ? (
              groups.data && groups.data.groups.length > 0 ? (
                <div className="space-y-2">
                  <h4 className="text-xs font-medium text-zinc-500">Most repeated, last {errRange}</h4>
                  <ul className="divide-y divide-line">
                    {groups.data.groups.map((g) => (
                      <li key={g.message} className="flex items-start gap-3 py-2">
                        <span className="w-12 shrink-0 text-right font-mono text-[13px] tabular-nums">{g.seen}</span>
                        <div className="min-w-0 flex-1">
                          <p className="break-words font-mono text-xs">{g.message}</p>
                          <p className="text-xs text-zinc-500">last {formatTime(g.last_seen, tz)}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-[13px] text-zinc-500">No errors in this range.</p>
              )
            ) : (
              <p className="text-xs text-zinc-500">Messages are shown to people who can view this environment's logs.</p>
            )}
          </>
        )}
      </Section>
    </div>
  );
}
