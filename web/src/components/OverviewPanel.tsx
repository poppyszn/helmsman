import { Link } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { api, formatPct, formatTime, type App, type Monitoring, type DeploymentsResponse, type EnvStatus, type TimelineResp } from "@/lib/api";
import { envLabel } from "@/lib/envname";
import { StatusDot } from "@/components/StatusBadge";
import { RunStatusBadge } from "@/components/RunStatus";
import { CertChip } from "@/components/CertChip";

const levelDot = { ok: "bg-healthy", info: "bg-zinc-600", warn: "bg-degraded", bad: "bg-down" } as const;

function Section({ title, to, children }: { title: string; to?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl bg-surface-1 p-5 shadow-[var(--shadow-raised)]">
      <div className="flex items-center justify-between">
        <h3 className="text-[13px] font-semibold">{title}</h3>
        {to && (
          <Link to={to} className="inline-flex items-center gap-1 text-xs text-zinc-500 transition-colors hover:text-fg">
            View all <ArrowRight className="size-3" strokeWidth={1.75} />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** The app at a glance: every environment side by side, the latest deployments and what just happened. */
export function OverviewPanel({ app, env, tz }: { app: App; env: string; tz: string }) {
  const statuses = useQueries({
    queries: app.environments.map((e) => ({
      queryKey: ["status", app.id, e.env],
      queryFn: () => api<EnvStatus>(`/api/apps/${app.id}/envs/${e.env}/status`),
      refetchInterval: 15_000,
    })),
  });
  const monitoring = useQueries({
    queries: app.environments.map((e) => ({
      queryKey: ["monitoring", app.id, e.env],
      queryFn: () => api<Monitoring>(`/api/apps/${app.id}/envs/${e.env}/monitoring`),
      refetchInterval: 60_000,
    })),
  });
  const timeline = useQuery<TimelineResp>({ queryKey: ["timeline", app.id, env], queryFn: () => api(`/api/apps/${app.id}/envs/${env}/timeline`), refetchInterval: 15_000 });
  const deployments = useQuery<DeploymentsResponse>({ queryKey: ["deployments", app.id, env], queryFn: () => api(`/api/apps/${app.id}/envs/${env}/deployments`), refetchInterval: 30_000 });

  const revisions = statuses.map((s) => s.data?.container?.revision).filter((r): r is string => !!r);
  const drift = new Set(revisions).size > 1;
  const base = `/apps/${app.id}/${env}`;

  return (
    <div className="space-y-4">
      <Section title="Environments">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-xs text-zinc-500">
                <th className="pb-2 pr-4 font-medium">Environment</th>
                <th className="pb-2 pr-4 font-medium">Status</th>
                <th className="pb-2 pr-4 font-medium">Revision</th>
                <th className="pb-2 pr-4 font-medium">Uptime, 30 days</th>
                <th className="pb-2 pr-4 font-medium">Errors, 24 hours</th>
                <th className="pb-2 pr-4 font-medium">Container</th>
                <th className="pb-2 font-medium">Last restart</th>
              </tr>
            </thead>
            <tbody>
              {app.environments.map((e, i) => {
                const s = statuses[i]?.data;
                const mon = monitoring[i]?.data;
                return (
                  <tr key={e.env} className="group">
                    <td className="py-2 pr-4">
                      <Link to={`/apps/${app.id}/${e.env}`} className="font-medium transition-colors hover:text-accent">
                        {envLabel(e.env)}
                      </Link>
                    </td>
                    <td className="py-2 pr-4">
                      <span className="inline-flex items-center gap-2">
                        <StatusDot status={e.status} />
                        {e.status}
                      </span>
                    </td>
                    <td className="py-2 pr-4 font-mono text-xs">{s?.container?.revision ? s.container.revision.slice(0, 7) : <span className="text-zinc-500">unknown</span>}</td>
                    <td className="py-2 pr-4 font-mono text-xs tabular-nums">
                      {mon ? formatPct(mon.windows["30d"]?.uptime_pct ?? null) : "-"}
                      {mon?.cert && mon.cert.state !== "ok" && (
                        <span className="ml-2 font-sans"><CertChip cert={mon.cert} /></span>
                      )}
                    </td>
                    <td className="py-2 pr-4 font-mono text-xs tabular-nums text-zinc-400">{mon ? (mon.errors.enabled ? mon.windows["24h"]?.errors ?? 0 : "off") : "-"}</td>
                    <td className="py-2 pr-4 text-zinc-400">{s?.container ? `${s.container.state}, ${s.container.restart_count} restart${s.container.restart_count === 1 ? "" : "s"}` : "-"}</td>
                    <td className="py-2 text-zinc-400">{s?.last_restart ? formatTime(s.last_restart, tz) : "never"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {drift && <p className="text-xs text-degraded">The environments run different revisions.</p>}
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Latest deployments" to={`${base}/deployments`}>
          {deployments.isLoading ? (
            <p className="text-xs text-zinc-500">Loading</p>
          ) : !deployments.data?.configured ? (
            <p className="text-[13px] text-zinc-500">No deploy workflow in the catalog for this app.</p>
          ) : deployments.data.deployments.length === 0 ? (
            <p className="text-[13px] text-zinc-500">No deployments yet.</p>
          ) : (
            <ul className="space-y-3">
              {deployments.data.deployments.slice(0, 4).map((d) => (
                <li key={d.run_id} className="flex items-center gap-3">
                  <RunStatusBadge status={d.status} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px]">{d.title}</p>
                    <p className="truncate font-mono text-xs text-zinc-500">
                      {d.commit.slice(0, 7)} by {d.actor}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-zinc-500">{formatTime(d.at, tz).split(",")[0]}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Recent activity" to={`${base}/timeline`}>
          {timeline.isLoading ? (
            <p className="text-xs text-zinc-500">Loading</p>
          ) : !timeline.data || timeline.data.entries.length === 0 ? (
            <p className="text-[13px] text-zinc-500">Nothing has happened here yet.</p>
          ) : (
            <ul className="space-y-3">
              {timeline.data.entries.slice(0, 5).map((t, i) => (
                <li key={`${t.at}-${i}`} className="flex items-start gap-3">
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${levelDot[t.level]}`} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px]">{t.title}</p>
                    <p className="truncate text-xs text-zinc-500">{t.actor ? `${t.actor} · ` : ""}{formatTime(t.at, tz)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
