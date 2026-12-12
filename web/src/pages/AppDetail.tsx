import { useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  RotateCw,
  ExternalLink,
  Copy,
  Check,
  Globe,
} from "lucide-react";
import { api, formatTime, useMe, type App, type Env, type EnvStatus, type Monitoring } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { LiveDot, StatusBadge, StatusDot } from "@/components/StatusBadge";
import { Segmented } from "@/components/Segmented";
import { Tabs } from "@/components/Tabs";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { motion } from "motion/react";
import { spring } from "@/lib/motion";
import { envLabel } from "@/lib/envname";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { LogViewer } from "@/components/LogViewer";
import { LogHistory } from "@/components/LogHistory";
import { RunsPanel } from "@/components/RunsPanel";
import { DeploymentsPanel } from "@/components/DeploymentsPanel";
import { OverviewPanel } from "@/components/OverviewPanel";
import { MonitoringPanel } from "@/components/MonitoringPanel";
import { CertChip } from "@/components/CertChip";
import { TimelinePanel } from "@/components/TimelinePanel";
import { AppTitle } from "@/components/AppTitle";

type Tab = "overview" | "monitoring" | "logs" | "timeline" | "events" | "runs" | "deployments";
const TABS: Tab[] = ["overview", "monitoring", "logs", "timeline", "events", "runs", "deployments"];

const reasonText: Record<string, string> = {
  agent_offline: "The host agent on this server is offline.",
  docker_unavailable: "Docker is not reachable on the host.",
  container_missing: "No container matches this app's compose service.",
};

export default function AppDetail() {
  // The address says where you are: /apps/<app>/<environment>/<tab>, so a link or a reload lands on the same view.
  const { appId, env: envParam, tab: tabParam } = useParams();
  const navigate = useNavigate();

  const { data, isPending, error } = useQuery<App>({
    queryKey: ["app", appId],
    queryFn: () => api(`/api/apps/${appId}`),
    refetchInterval: 15_000,
  });
  // The same list the Apps page uses (shared cache), for the switcher between apps of one repository.
  const all = useQuery<App[]>({ queryKey: ["apps"], queryFn: () => api("/api/apps"), staleTime: 15_000 });

  if (isPending) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading app">
        <div className="h-4 w-40 animate-pulse rounded bg-surface-1" />
        <div className="h-8 w-64 animate-pulse rounded bg-surface-1" />
        <div className="h-24 animate-pulse rounded-xl bg-surface-1" />
        <div className="h-64 animate-pulse rounded-xl bg-surface-1" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card className="bg-surface-1">
        <h2 className="text-sm font-semibold text-amber-400">Not Found</h2>
        <p className="text-xs text-zinc-400 mt-1">
          App not found or access restricted.
        </p>
        <Link to="/" className="inline-block text-xs text-sky-400 hover:text-sky-300 mt-3 underline">
          Back to apps
        </Link>
      </Card>
    );
  }

  const env = data.environments.find((e) => e.env === envParam) ?? data.environments[0];
  const tab = TABS.find((t) => t === tabParam) ?? "overview";
  // An address with an unknown environment or tab is corrected to the nearest real one.
  if ((envParam && env.env !== envParam) || (tabParam && tab !== tabParam)) {
    return <Navigate replace to={envParam && env.env === envParam && tabParam ? `/apps/${data.id}/${env.env}` : `/apps/${data.id}`} />;
  }

  return (
    <div className="space-y-6">
      {/* App Header: the repository above the title, which is also the switcher between its apps */}
      <div className="space-y-2">
        <p className="font-mono text-[13px] text-zinc-500">
          {data.repo.includes("/") ? (
            <>
              {data.repo.split("/")[0]}/<span className="text-zinc-300">{data.repo.split("/")[1]}</span>
            </>
          ) : (
            data.repo
          )}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <AppTitle current={data} apps={all.data ?? []} env={env.env} tab={tabParam} />
        </div>
      </div>

      <EnvInspector switcher={
          <div role="tablist" aria-label="Environments" className="inline-flex flex-wrap rounded-[9px] bg-surface-2 p-0.5 text-[13px] font-medium">
        {data.environments.map((e) => {
          const isActive = e.env === env.env;
          return (
            <button
              key={e.env}
              role="tab"
              aria-selected={isActive}
              onClick={() => navigate(`/apps/${data.id}/${e.env}${tabParam ? `/${tabParam}` : ""}`)}
              className={`relative flex cursor-pointer select-none items-center gap-2 rounded-[7px] px-3 py-1.5 transition-colors ${isActive ? "text-fg" : "text-zinc-400 hover:text-fg"}`}
            >
              {isActive && (
                <motion.span layoutId="env-indicator" transition={spring.indicator} className="absolute inset-0 rounded-[7px] bg-surface-3" />
              )}
              <span className="relative flex items-center gap-2">
                <StatusDot status={e.status} />
                <span>{envLabel(e.env)}</span>
              </span>
            </button>
          );
        })}
      </div>
        } data={data} app={data.id} repo={data.repo} tags={data.tags} env={env} tab={tab} onTab={(t) => navigate(`/apps/${data.id}/${env.env}/${t}`)} />
    </div>
  );
}

function EnvInspector({ switcher, data, app, repo, tags, env, tab: activeTab, onTab: setActiveTab }: { switcher: ReactNode; data: App; app: string; repo: string; tags: string[]; env: Env; tab: Tab; onTab: (t: Tab) => void }) {
  const { data: me } = useMe();
  const tz = me?.display_tz ?? "UTC";
  const qc = useQueryClient();
  const [logMode, setLogMode] = useState<"live" | "history">("live");
  const [copiedSha, setCopiedSha] = useState(false);

  const q = useQuery<EnvStatus>({
    queryKey: ["status", app, env.env],
    queryFn: () => api(`/api/apps/${app}/envs/${env.env}/status`),
    refetchInterval: 10_000,
  });

  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const restart = useMutation({
    mutationFn: () =>
      api<{ message: string }>(`/api/apps/${app}/envs/${env.env}/restart`, { method: "POST" }),
    onSuccess: () => {
      setConfirm(false);
      setDone("Restart requested.");
      qc.invalidateQueries({ queryKey: ["status", app, env.env] });
      setTimeout(() => setDone(null), 4000);
    },
  });

  if (q.isPending) {
    return (
      <div className="py-12 text-zinc-500 text-xs font-mono">
        querying status...
      </div>
    );
  }

  if (q.error || !q.data) {
    return (
      <div className="text-rose-400 text-xs font-mono py-4">
        Status unavailable.
      </div>
    );
  }

  const s = q.data;
  const c = s.container;
  const lastProbe = s.health.latest;

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSha(true);
    setTimeout(() => setCopiedSha(false), 2000);
  };

  const allTabs: { id: Tab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "monitoring", label: "Monitoring" },
    { id: "logs", label: "Logs" },
    { id: "timeline", label: "Timeline" },
    { id: "events", label: `Events (${s.events.length})` },
    { id: "runs", label: "Runs" },
    { id: "deployments", label: "Deployments" },
  ];
  // Nothing to migrate or seed (a frontend, a static site): no Runs tab.
  const tabs = allTabs.filter((t) => !(t.id === "runs" && env.runner === "none"));

  return (
    <div className="space-y-6">
      {/* Top Action & Reason Line */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          {switcher}
          <StatusBadge status={s.status} />
          {s.crash_loop && (
            <Badge tone="bad">crash loop</Badge>
          )}
          {s.agent.outdated && <Badge tone="warn">agent outdated</Badge>}
        </div>

        <Button
          variant="default"
          size="default"
          onClick={() => setConfirm(true)}
          disabled={!s.can_restart}
          title={s.blocked.restart || "Restart container"}
        >
          <RotateCw className={`size-3.5 ${restart.isPending ? "animate-spin" : ""}`} strokeWidth={1.5} />
          <span>Restart container</span>
        </Button>
      </div>

      {s.reason && (
        <div className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-200 font-mono">
          {reasonText[s.reason]} {s.reason === "agent_offline" && <>Last seen {formatTime(s.agent.last_seen, tz)}.</>}
        </div>
      )}

      {done && (
        <div className="rounded-lg bg-emerald-500/10 p-2.5 text-xs text-emerald-300 font-mono">
          {done}
        </div>
      )}

      {/* The views on the left, the facts about this environment in a rail on the right */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-3">
        <Tabs id="env-tabs" label="Environment views" value={activeTab} tabs={tabs} onChange={setActiveTab} />

        <div key={`${env.env}:${activeTab}`} className="animate-fade-in">
        {activeTab === "overview" ? (
          <OverviewPanel app={data} env={env.env} tz={tz} />
        ) : activeTab === "monitoring" ? (
          <MonitoringPanel app={app} env={env.env} tz={tz} canLogs={s.can_logs} />
        ) : activeTab === "timeline" ? (
          <TimelinePanel app={app} env={env.env} tz={tz} />
        ) : activeTab === "runs" ? (
          <RunsPanel app={app} env={env.env} tier={env.tier} tz={tz} />
        ) : activeTab === "deployments" ? (
          <DeploymentsPanel app={app} env={env.env} tz={tz} />
        ) : activeTab === "logs" ? (
          <div className="space-y-3">
            <Segmented id="logmode" label="Log mode" value={logMode} onChange={setLogMode} options={[{ value: "live", label: "Live tail" }, { value: "history", label: "History" }]} />
            {logMode === "live" ? (
              <LogViewer
                app={app}
                env={env.env}
                tz={tz}
                disabledReason={s.blocked.logs || (s.can_logs ? undefined : "You do not have permission to view logs for this environment.")}
              />
            ) : s.can_logs ? (
              <LogHistory app={app} env={env.env} tz={tz} />
            ) : (
              <p className="rounded-md bg-amber-500/10 p-2.5 text-xs text-amber-300 font-mono">You do not have permission to view logs for this environment.</p>
            )}
          </div>
        ) : (
          <div>
            {s.events.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-500 font-mono">
                no events recorded
              </div>
            ) : (
              <Table>
                <thead>
                  <Tr>
                    <Th>Time</Th>
                    <Th>Event</Th>
                    <Th>Detail</Th>
                  </Tr>
                </thead>
                <tbody>
                  {s.events.map((e, i) => (
                    <Tr key={i}>
                      <Td className="font-mono text-xs text-zinc-400">
                        {formatTime(e.at, tz)}
                      </Td>
                      <Td>
                        <Badge
                          tone={
                            e.event === "die" || e.event === "oom"
                              ? "bad"
                              : e.event === "start" || e.event === "restart"
                              ? "ok"
                              : "default"
                          }
                        >
                          {e.event}
                        </Badge>
                      </Td>
                      <Td className="font-mono text-xs text-zinc-200">
                        {e.detail || "-"}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </div>
        )}
        </div>
      </div>

      <aside aria-label="Environment details" className="space-y-4 xl:sticky xl:top-4 xl:self-start">
        {env.url && <SiteCard url={env.url} app={app} env={env.env} />}
        <div className="space-y-5 rounded-2xl bg-surface-1 p-5 shadow-[var(--shadow-raised)]">
          <Detail label="Health probe">
            {lastProbe ? (
              <>
                <div className="flex items-baseline gap-1.5">
                  <AnimatedNumber value={lastProbe.latency_ms} className="font-mono text-2xl font-semibold tracking-tight" />
                  <span className="font-mono text-[13px] text-zinc-500">ms</span>
                </div>
                <p className={`text-xs ${lastProbe.http_code < 400 ? "text-healthy" : "text-down"}`}>HTTP {lastProbe.http_code}</p>
              </>
            ) : (
              <p className="text-[13px] text-zinc-500">{s.health.configured ? "No probe yet" : "No health check configured"}</p>
            )}
          </Detail>
          <Detail label="Container">
            {c ? (
              <>
                <p className="text-[15px] font-semibold capitalize">{c.state}</p>
                <p className="text-xs text-zinc-500">
                  {c.restart_count} restart{c.restart_count === 1 ? "" : "s"}
                </p>
              </>
            ) : (
              <p className="text-[13px] text-zinc-500">No container found</p>
            )}
          </Detail>
          <Detail label="Revision">
            {c?.revision ? (
              <>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[15px] font-semibold">{c.revision.slice(0, 7)}</span>
                  <button onClick={() => copyToClipboard(c.revision)} className="rounded p-1 text-zinc-500 transition-colors hover:text-fg" title="Copy SHA" aria-label="Copy revision">
                    {copiedSha ? <Check className="size-3.5 text-healthy" strokeWidth={2} /> : <Copy className="size-3.5" strokeWidth={1.75} />}
                  </button>
                </div>
                <p className="truncate font-mono text-xs text-zinc-500">{c.image}</p>
              </>
            ) : (
              <p className="text-[13px] text-zinc-500">Not reported by the image</p>
            )}
          </Detail>
          <Detail label="Host agent">
            {s.agent.online ? (
              <>
                <p className="flex items-center gap-2 text-[15px] font-semibold">
                  <LiveDot />
                  Online
                </p>
                <p className="font-mono text-xs text-zinc-500">v{s.agent.version}</p>
              </>
            ) : (
              <>
                <p className="text-[15px] font-semibold text-zinc-500">Offline</p>
                <p className="text-xs text-zinc-500">Last seen {formatTime(s.agent.last_seen, tz)}</p>
              </>
            )}
          </Detail>
        </div>

        <div className="space-y-4 rounded-2xl bg-surface-1 p-5 shadow-[var(--shadow-raised)]">
          <Detail label="Links">
            <ul aria-label="Quick links" className="space-y-1.5">
              {[{ name: "Repository", url: `https://github.com/${repo}` }, ...(env.links ?? [])].map((l) => (
                <li key={`${l.name}-${l.url}`}>
                  <a href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[13px] text-zinc-300 transition-colors hover:text-fg">
                    {l.name}
                    <ExternalLink className="size-3 text-zinc-500" strokeWidth={1.5} />
                  </a>
                </li>
              ))}
            </ul>
          </Detail>
          {tags.length > 0 && (
            <Detail label="Tags">
              <div className="flex flex-wrap gap-1.5">
                {tags.map((t) => (
                  <span key={t} className="rounded-[5px] bg-surface-3 px-1.5 py-0.5 font-mono text-xs text-zinc-400">
                    {t}
                  </span>
                ))}
              </div>
            </Detail>
          )}
        </div>
      </aside>
      </div>

      {/* Confirm Dialog */}
      <ConfirmDialog
        open={confirm}
        title={`Restart ${app}/${env.env}?`}
        body={
          env.tier === "prod" ? (
            <span className="text-fg">
              This is a production environment. Active connections may be disrupted.
            </span>
          ) : (
            `The container running ${app} on ${env.env} will be restarted.`
          )
        }
        confirmLabel="Restart container"
                requireText={env.tier === "prod" ? env.env : undefined}
        busy={restart.isPending}
        error={restart.error ? (restart.error as Error).message : null}
        onConfirm={() => restart.mutate()}
        onCancel={() => setConfirm(false)}
      />
    </div>
  );
}

/** The address of the running app: its own icon when the site has one, the host, and a link out. */
function SiteCard({ url, app, env }: { url: string; app: string; env: string }) {
  const [broken, setBroken] = useState(false);
  const mon = useQuery<Monitoring>({ queryKey: ["monitoring", app, env], queryFn: () => api(`/api/apps/${app}/envs/${env}/monitoring`), refetchInterval: 60_000 });
  let origin = "";
  try {
    origin = new URL(url).origin;
  } catch {
    /* an address that does not parse gets the plain icon */
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="group flex items-center gap-3 rounded-2xl bg-surface-1 p-4 shadow-[var(--shadow-raised)] transition-colors hover:bg-surface-2"
    >
      <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface-3">
        {origin && !broken ? (
          <img src={`${origin}/favicon.ico`} alt="" width={20} height={20} onError={() => setBroken(true)} className="size-5 object-contain" />
        ) : (
          <Globe className="size-5 text-zinc-500" strokeWidth={1.5} />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-medium text-zinc-500">Live URL</span>
        <span className="block truncate font-mono text-[13px] text-fg">{url.replace(/^https?:\/\//, "")}</span>
        {mon.data?.cert && <CertChip cert={mon.data.cert} />}
      </span>
      <ExternalLink className="size-4 shrink-0 text-zinc-500 transition-colors group-hover:text-fg" strokeWidth={1.75} />
    </a>
  );
}

/** One fact in the rail: a quiet label, then the value and a line of context. */
function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="text-xs font-medium text-zinc-500">{label}</div>
      {children}
    </div>
  );
}
