import * as React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronRight, ExternalLink, Pencil, Plus, Search, Tag, Trash2, Wrench, X } from "lucide-react";
import { api, ApiError, useMe, type App, type CustomApp, type Status } from "@/lib/api";
import { worstStatus } from "@/lib/appstatus";
import { menuKeyDown, useDismiss, useFocusItem } from "@/lib/useDismiss";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusDot } from "@/components/StatusBadge";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { Collapse } from "@/components/Collapse";
import { motion } from "motion/react";
import { spring, stagger } from "@/lib/motion";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ConfirmDialog";

const ORG_KEY = "helmsman.org";
const remembered = () => {
  try {
    return localStorage.getItem(ORG_KEY) ?? "";
  } catch {
    return "";
  }
};

function TagFilter({ tagList, selected, counts, ownTags, onToggle, onClear }: {
  tagList: string[];
  selected: string[];
  counts: Map<string, number>;
  ownTags: Set<string>;
  onToggle: (t: string) => void;
  onClear: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const box = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  useDismiss(open, box, close);
  useFocusItem(open, box);
  const shown = tagList.filter((t) => t.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div ref={box} className="relative">
        <Button type="button" variant="outline" size="sm" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Tag className="size-3.5 text-zinc-500" strokeWidth={1.5} />
          Tags{selected.length > 0 && <span className="rounded bg-surface-3 px-1.5 text-white">{selected.length}</span>}
          <ChevronDown className="size-3.5 text-zinc-500" strokeWidth={1.5} />
        </Button>
        {open && (
          <div role="group" aria-label="Filter by tag" onKeyDown={menuKeyDown} className="absolute left-0 z-20 mt-1.5 w-64 origin-top-left animate-pop-in rounded-xl bg-surface-0 p-2 shadow-2xl">
            {tagList.length > 8 && (
              <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a tag..." aria-label="Find a tag" className="mb-2 h-8 bg-black text-xs" />
            )}
            <div className="max-h-64 overflow-y-auto">
              {shown.map((t) => (
                <button
                  key={t}
                  type="button"
                  data-menu-item
                  aria-pressed={selected.includes(t)}
                  title={ownTags.has(t) ? "A tag from the catalog" : "An environment name"}
                  onClick={() => onToggle(t)}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs font-mono text-zinc-300 hover:bg-surface-3 cursor-pointer"
                >
                  <span className="flex size-4 items-center justify-center">{selected.includes(t) && <Check className="size-3.5 text-white" strokeWidth={2} />}</span>
                  <span className="flex-1 truncate">{t}</span>
                  <span className="text-zinc-500">{counts.get(t)}</span>
                </button>
              ))}
              {shown.length === 0 && <p className="px-2 py-1.5 text-xs text-zinc-500">No tag matches.</p>}
            </div>
          </div>
        )}
      </div>
      {selected.map((t) => (
        <button
          key={t}
          type="button"
          aria-label={`Remove tag ${t}`}
          onClick={() => onToggle(t)}
          className="flex items-center gap-1.5 rounded-md bg-surface-3 px-2.5 py-1.5 text-xs font-mono text-white cursor-pointer"
        >
          {t}
          <X className="size-3 text-zinc-400" strokeWidth={2} />
        </button>
      ))}
      {selected.length > 0 && (
        <button type="button" onClick={onClear} className="text-xs text-sky-400 hover:text-sky-300 cursor-pointer">
          clear
        </button>
      )}
    </div>
  );
}

const COLLAPSED_KEY = "helmsman.apps.collapsed";
const readCollapsed = (): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

const STATUS_LABEL: Record<Status, string> = { healthy: "healthy", degraded: "degraded", down: "down", unknown: "unknown" };
const STATUS_ORDER: Status[] = ["healthy", "degraded", "down", "unknown"];
const STATUS_COLOR: Record<Status, string> = { healthy: "var(--healthy)", degraded: "var(--degraded)", down: "var(--down)", unknown: "var(--text-faint)" };

/** Fleet health first: one count, a proportional bar and what needs attention, all from the real environment states. */
function FleetHealth({ apps }: { apps: App[] }) {
  const envs = apps.flatMap((a) => a.environments.map((e) => ({ app: a, env: e })));
  const counts = Object.fromEntries(STATUS_ORDER.map((st) => [st, envs.filter((x) => x.env.status === st).length])) as Record<Status, number>;
  const total = envs.length;
  if (total === 0) return null;
  const attention = envs.filter((x) => x.env.status === "down" || x.env.status === "degraded");
  return (
    <section aria-label="Fleet health" className="grid gap-4 rounded-xl bg-surface-1 p-5 shadow-[inset_0_0_0_1px_var(--line)] lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        <div className="flex items-baseline gap-3">
          <AnimatedNumber value={counts.healthy} className="font-mono text-[40px] font-semibold leading-none tracking-tight" />
          <span className="text-sm text-zinc-400">
            of {total} {total === 1 ? "environment" : "environments"} healthy across {apps.length} {apps.length === 1 ? "app" : "apps"}
          </span>
        </div>
        <div role="img" aria-label={STATUS_ORDER.map((st) => `${counts[st]} ${STATUS_LABEL[st]}`).join(", ")} className="flex h-2 gap-0.5 overflow-hidden rounded-full">
          {STATUS_ORDER.filter((st) => counts[st] > 0).map((st) => (
            <motion.span
              key={st}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={spring.layout}
              style={{ flex: counts[st], background: STATUS_COLOR[st], transformOrigin: "left" }}
              className="h-full"
            />
          ))}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
          {STATUS_ORDER.map((st) => (
            <span key={st} className="inline-flex items-center gap-2">
              <span aria-hidden className="size-2 rounded-full" style={{ background: STATUS_COLOR[st] }} />
              <AnimatedNumber value={counts[st]} className="font-mono font-medium" />
              <span className="text-zinc-400">{STATUS_LABEL[st]}</span>
            </span>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <div className="text-xs font-medium text-zinc-500">Needs attention</div>
        {attention.length === 0 ? (
          <p className="flex items-center gap-2 text-[13px] text-zinc-400">
            <Check className="size-4 text-healthy" strokeWidth={2} /> Nothing is down or degraded.
          </p>
        ) : (
          <ul className="space-y-1">
            {attention.slice(0, 4).map(({ app, env }) => (
              <li key={`${app.id}/${env.env}`}>
                <Link to={`/apps/${app.id}/${env.env}`} className="group flex items-center gap-3 rounded-lg px-2.5 py-2 transition-colors hover:bg-surface-2">
                  <StatusDot status={env.status} />
                  <span className="text-[13px] font-medium">{app.name}</span>
                  <span className="font-mono text-xs text-zinc-500">{env.env}</span>
                  <span className="ml-auto text-xs text-zinc-500">{STATUS_LABEL[env.status]}</span>
                  <ChevronRight className="size-4 text-zinc-600 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-300" strokeWidth={1.75} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Non-production environments read left to right in the order a change travels; production is always last. */
const ENV_RANK = (e: string) => {
  const i = ["dev", "develop", "development", "test", "qa", "stage", "staging", "preprod"].indexOf(e);
  return i === -1 ? 50 : i;
};

/** Apps grouped by repository: one table per repo with its environments as columns, so you read across an app or down an environment. */
function RepoGroups({ apps, openAll }: { apps: App[]; openAll: boolean }) {
  const [collapsed, setCollapsed] = React.useState<string[]>(readCollapsed);
  const toggle = (repo: string) =>
    setCollapsed((cur) => {
      const next = cur.includes(repo) ? cur.filter((r) => r !== repo) : [...cur, repo];
      try {
        localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
      } catch {
        /* a private window: the choice just is not remembered */
      }
      return next;
    });

  const byRepo = new Map<string, App[]>();
  for (const a of apps) byRepo.set(a.repo, [...(byRepo.get(a.repo) ?? []), a]);
  const repos = [...byRepo.keys()].sort((a, b) => a.localeCompare(b));

  return (
    <div className="space-y-4">
      {repos.map((repo, ri) => {
        const list = byRepo.get(repo)!.sort((a, b) => a.name.localeCompare(b.name));
        const envs = list.flatMap((a) => a.environments);
        const status = worstStatus(envs);
        const down = envs.filter((e) => e.status === "down").length;
        const degraded = envs.filter((e) => e.status === "degraded").length;
        const unknown = envs.filter((e) => e.status === "unknown").length;
        const open = openAll || !collapsed.includes(repo);
        const [owner, name] = repo.includes("/") ? repo.split("/", 2) : ["", repo];
        const columns = [...new Set(envs.map((e) => e.env))].sort((a, b) => {
          const pa = envs.some((e) => e.env === a && e.tier === "prod");
          const pb = envs.some((e) => e.env === b && e.tier === "prod");
          return Number(pa) - Number(pb) || ENV_RANK(a) - ENV_RANK(b) || a.localeCompare(b);
        });
        const isProdCol = (c: string) => envs.some((e) => e.env === c && e.tier === "prod");
        const summary = down > 0 ? `${down} down` : degraded > 0 ? `${degraded} degraded` : unknown > 0 ? `${unknown} unknown` : `all ${envs.length} healthy`;
        return (
          <motion.section
            key={repo}
            aria-label={`Repository ${repo}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring.list, ...stagger(ri) }}
            className="overflow-hidden rounded-xl bg-surface-1 shadow-[inset_0_0_0_1px_var(--line)]"
          >
            <h2>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => toggle(repo)}
                className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2/60"
              >
                <ChevronDown className={`size-4 text-zinc-500 transition-transform duration-200 ${open ? "" : "-rotate-90"}`} strokeWidth={1.75} />
                <span className="font-mono text-[13px]">
                  {owner && <span className="text-zinc-500">{owner}/</span>}
                  <span className="font-semibold text-fg">{name}</span>
                </span>
                <span className="text-xs text-zinc-500">
                  {list.length} {list.length === 1 ? "app" : "apps"}
                </span>
                <span className="ml-auto inline-flex items-center gap-2 text-[13px] text-zinc-400">
                  <StatusDot status={status} />
                  {summary}
                </span>
              </button>
            </h2>
            <Collapse open={open}>
              <table className="w-full border-separate border-spacing-0 text-left">
                <thead>
                  <tr className="bg-surface-2 text-xs font-medium text-zinc-500">
                    <th scope="col" className="h-9 px-4 font-medium">App</th>
                    {columns.map((c) => (
                      <th key={c} scope="col" className="h-9 px-4 font-medium">
                        <span className={`inline-flex items-center gap-1.5 ${isProdCol(c) ? "text-prod" : ""}`}>
                          {isProdCol(c) && <span aria-hidden className="size-1.5 rotate-45 bg-prod" />}
                          {c}
                        </span>
                      </th>
                    ))}
                    <th scope="col" className="h-9 w-10" />
                  </tr>
                </thead>
                <tbody>
                  {list.map((app) => (
                    <tr key={app.id} className="group/row transition-colors hover:bg-surface-2/70">
                      <th scope="row" className="border-t border-line px-4 py-3 text-left font-normal">
                        <Link to={`/apps/${app.id}`} className="block rounded focus-visible:outline-2">
                          <motion.span layoutId={`app-name-${app.id}`} transition={spring.layout} className="block truncate text-sm font-semibold">
                            {app.name}
                          </motion.span>
                          {app.tags.length > 0 && (
                            <span className="mt-1 flex flex-wrap gap-1.5">
                              {app.tags.map((t) => (
                                <span key={t} className="rounded-[5px] bg-surface-3 px-1.5 py-0.5 font-mono text-xs text-zinc-400">
                                  {t}
                                </span>
                              ))}
                            </span>
                          )}
                        </Link>
                      </th>
                      {columns.map((c) => {
                        const e = app.environments.find((x) => x.env === c);
                        return (
                          <td key={c} className="border-t border-line px-4 py-3 text-[13px]">
                            {e ? (
                              <Link to={`/apps/${app.id}/${e.env}`} title={`${e.env} (${e.tier}): ${e.status}`} className="inline-flex items-center gap-2 rounded">
                                <motion.span layoutId={`dot-${app.id}-${e.env}`} transition={spring.layout} className="inline-flex">
                                  <StatusDot status={e.status} />
                                </motion.span>
                                <span className={e.status === "healthy" ? "text-fg" : e.status === "unknown" ? "text-zinc-400" : e.status === "down" ? "text-down" : "text-degraded"}>
                                  {STATUS_LABEL[e.status]}
                                </span>
                              </Link>
                            ) : (
                              <span className="text-zinc-600">not deployed</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="border-t border-line px-2 text-right">
                        <Link to={`/apps/${app.id}`} aria-label={`Open ${app.name}`} className="inline-grid size-8 place-items-center rounded-md text-zinc-600 transition-colors group-hover/row:text-zinc-300">
                          <ChevronRight className="size-4 transition-transform group-hover/row:translate-x-0.5" strokeWidth={1.75} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Collapse>
          </motion.section>
        );
      })}
    </div>
  );
}

export default function Apps() {
  const { data: me } = useMe();
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = React.useState("");
  const tierFilter = (params.get("tier") ?? "all") as "all" | "prod" | "nonprod";
  const tags = params.getAll("tag");

  const { data = [], isPending, error } = useQuery<App[]>({
    queryKey: ["apps"],
    queryFn: () => api("/api/apps"),
    refetchInterval: 15_000,
  });
  const tools = useQuery<CustomApp[]>({ queryKey: ["custom-apps"], queryFn: () => api("/api/custom-apps") });

  const orgs = React.useMemo(() => [...new Set(data.map((a) => a.org))].sort(), [data]);
  // The organization comes from the address, else from the last one chosen on this browser, when it still exists.
  const orgParam = params.get("org");
  const org = orgParam ?? (orgs.length > 1 && orgs.includes(remembered()) ? remembered() : "");

  const update = (mut: (p: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    mut(next);
    setParams(next, { replace: true });
  };
  const chooseOrg = (o: string) => {
    try {
      if (o) localStorage.setItem(ORG_KEY, o);
      else localStorage.removeItem(ORG_KEY);
    } catch {
      /* a private window: the choice just is not remembered */
    }
    update((p) => (o ? p.set("org", o) : p.delete("org")));
  };
  const toggleTag = (t: string) =>
    update((p) => {
      const cur = p.getAll("tag");
      p.delete("tag");
      (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]).forEach((x) => p.append("tag", x));
    });

  if (isPending) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading apps">
        <div className="h-8 w-48 animate-pulse rounded bg-surface-1" />
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl bg-surface-1" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <Card className="bg-surface-1">
        <h3 className="text-sm font-semibold text-amber-400">Access Restricted</h3>
        <p className="text-xs text-zinc-400 mt-1">You do not have permission to view any applications in the catalog.</p>
      </Card>
    );
  }

  // An app has a tag when it carries it or has an environment of that name (so prod and develop work as filters).
  const hasTag = (app: App, t: string) => app.tags.includes(t) || app.environments.some((e) => e.env === t);
  const inOrg = data.filter((a) => !org || a.org === org);
  const q = filter.toLowerCase();
  const filteredApps = inOrg.filter((app) => {
    const matchesQuery = app.name.toLowerCase().includes(q) || app.repo.toLowerCase().includes(q) || app.environments.some((e) => e.env.toLowerCase().includes(q));
    if (!matchesQuery) return false;
    if (tierFilter !== "all" && !app.environments.some((e) => e.tier === tierFilter)) return false;
    return tags.every((t) => hasTag(app, t));
  });

  // The tags to offer: the apps' own tags first, then environment names, each with how many apps carry it.
  const counts = new Map<string, number>();
  for (const a of inOrg) for (const t of new Set([...a.tags, ...a.environments.map((e) => e.env)])) counts.set(t, (counts.get(t) ?? 0) + 1);
  const ownTags = new Set(inOrg.flatMap((a) => a.tags));
  const tagList = [...counts.keys()].sort((a, b) => Number(ownTags.has(b)) - Number(ownTags.has(a)) || a.localeCompare(b));

  const shownTools = (tools.data ?? []).filter((t) => tags.every((x) => t.tags.includes(x)));

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-white tracking-tight">Applications</h1>

        <div className="flex flex-wrap items-center gap-3">
          {orgs.length > 1 && (
            <label className="flex items-center gap-2 text-xs font-mono text-zinc-400">
              Organization
              <select
                aria-label="Organization"
                value={org}
                onChange={(e) => chooseOrg(e.target.value)}
                className="h-9 rounded-md bg-surface-2 px-3 text-xs text-zinc-100 font-mono focus:outline-none cursor-pointer"
              >
                <option value="" className="bg-black text-white">All organizations</option>
                {orgs.map((o) => (
                  <option key={o} value={o} className="bg-black text-white">
                    {o}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="relative w-60">
            <Search className="absolute left-3 top-2.5 size-3.5 text-zinc-500" strokeWidth={1.5} />
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search apps or repos..." className="pl-8 h-9 text-xs bg-surface-2" />
          </div>

          <div className="flex rounded-lg bg-surface-2 p-1 text-xs font-mono">
            {(["all", "prod", "nonprod"] as const).map((tier) => (
              <button
                key={tier}
                onClick={() => update((p) => (tier === "all" ? p.delete("tier") : p.set("tier", tier)))}
                className={`rounded-md px-3 py-1 text-xs capitalize transition-colors cursor-pointer select-none font-medium ${
                  tierFilter === tier ? "bg-surface-3 text-white shadow-sm" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {tier}
              </button>
            ))}
          </div>
        </div>
      </div>

      <FleetHealth apps={inOrg} />

      {tagList.length > 0 && (
        <TagFilter tagList={tagList} selected={tags} counts={counts} ownTags={ownTags} onToggle={toggleTag} onClear={() => update((p) => p.delete("tag"))} />
      )}

      {filteredApps.length === 0 ? (
        <div className="py-16 text-center text-sm text-zinc-500 font-mono">{filter || tags.length || org ? "no matching apps" : "no apps declared in catalog"}</div>
      ) : (
        <RepoGroups apps={filteredApps} openAll={!!filter || tags.length > 0 || tierFilter !== "all"} />
      )}

      <Tools tools={shownTools} total={tools.data?.length ?? 0} admin={!!me?.can.admin} />
    </div>
  );
}

type ToolDraft = { id?: number; name: string; url: string; description: string; tags: string };

/** External tools kept in one place: Grafana, Sentry, the wiki. Links only; an admin manages them. */
function Tools({ tools, total, admin }: { tools: CustomApp[]; total: number; admin: boolean }) {
  const qc = useQueryClient();
  const [form, setForm] = React.useState<ToolDraft | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [del, setDel] = React.useState<CustomApp | null>(null);

  const save = useMutation({
    mutationFn: (d: ToolDraft) => {
      const body = { name: d.name, url: d.url, description: d.description, tags: d.tags.split(/[\s,]+/).filter(Boolean) };
      return d.id === undefined ? api("/api/admin/custom-apps", { method: "POST", json: body }) : api(`/api/admin/custom-apps/${d.id}`, { method: "PUT", json: body });
    },
    onSuccess: () => {
      setForm(null);
      setErr(null);
      void qc.invalidateQueries({ queryKey: ["custom-apps"] });
    },
    onError: (e) => setErr(e instanceof ApiError ? e.message : "that did not work"),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api(`/api/admin/custom-apps/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setDel(null);
      void qc.invalidateQueries({ queryKey: ["custom-apps"] });
    },
  });

  if (total === 0 && !admin) return null;
  return (
    // Pinned to the bottom of the window, so the tools stay in reach however long the list of apps is. A tall tools
    // section scrolls inside itself, so the apps always keep most of the screen.
    <section aria-label="Tools" className="sticky bottom-0 z-10 max-h-[40vh] space-y-3 overflow-y-auto bg-black pb-4 pt-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Wrench className="size-4 text-zinc-500" strokeWidth={1.5} />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">Tools</h2>
          <span className="text-xs text-zinc-500">links to the other tools your team uses</span>
        </div>
        {admin && (
          <Button size="sm" variant="outline" onClick={() => { setErr(null); setForm({ name: "", url: "", description: "", tags: "" }); }}>
            <Plus className="size-3.5" strokeWidth={1.5} />
            Add tool
          </Button>
        )}
      </div>

      {form && (
        <form
          aria-label={form.id === undefined ? "New tool" : "Edit tool"}
          className="grid gap-3.5 rounded-xl bg-surface-1 p-5 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            setErr(null);
            save.mutate(form);
          }}
        >
          <label className="block text-xs font-mono text-zinc-400">
            Name
            <Input className="mt-1.5 bg-black" placeholder="Grafana" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="block text-xs font-mono text-zinc-400">
            Address
            <Input className="mt-1.5 bg-black" placeholder="https://grafana.example.com" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
          </label>
          <label className="block text-xs font-mono text-zinc-400 sm:col-span-2">
            Description <span className="text-zinc-600">(optional)</span>
            <Input className="mt-1.5 bg-black" placeholder="Dashboards and alerts" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <label className="block text-xs font-mono text-zinc-400 sm:col-span-2">
            Tags <span className="text-zinc-600">(optional, separated by commas: they appear in the tag filter)</span>
            <Input className="mt-1.5 bg-black" placeholder="monitoring, prod" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
          </label>
          {err && (
            <p role="alert" className="rounded-lg bg-rose-500/10 p-3 text-sm text-rose-300 sm:col-span-2">
              {err}
            </p>
          )}
          <div className="flex gap-2.5 sm:col-span-2">
            <Button type="submit" disabled={save.isPending}>
              {form.id === undefined ? "Add tool" : "Save changes"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setForm(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {tools.length === 0 ? (
        <p className="rounded-xl bg-surface-1 p-5 text-sm text-zinc-500">{total === 0 ? "No tools yet. Add the links your team keeps reaching for, so they live in one place." : "No tools match these tags."}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((t) => (
            <div key={t.id} className="group relative rounded-xl bg-surface-1 px-4 py-3 transition-colors hover:bg-surface-2" aria-label={`Tool ${t.name}`}>
              <a href={t.url} target="_blank" rel="noopener noreferrer" className="block focus:outline-none">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-sky-400 group-hover:text-sky-300">{t.name}</span>
                  <ExternalLink className="size-3.5 shrink-0 text-zinc-500" strokeWidth={1.5} />
                </div>
                {t.description && <p className="mt-0.5 truncate text-sm text-zinc-400">{t.description}</p>}
                <div className="mt-1 flex items-center gap-2">
                  <span className="truncate font-mono text-xs text-zinc-600">{new URL(t.url).host}</span>
                  {t.tags.map((x) => (
                    <span key={x} className="rounded bg-surface-3 px-1.5 py-0.5 text-xs font-mono text-zinc-400">
                      {x}
                    </span>
                  ))}
                </div>
              </a>
              {admin && (
                <div className="absolute right-2 top-7 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  <button
                    type="button"
                    title="Edit"
                    aria-label={`Edit ${t.name}`}
                    onClick={() => { setErr(null); setForm({ id: t.id, name: t.name, url: t.url, description: t.description, tags: t.tags.join(", ") }); }}
                    className="rounded p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-white"
                  >
                    <Pencil className="size-3.5" strokeWidth={1.5} />
                  </button>
                  <button type="button" title="Delete" aria-label={`Delete ${t.name}`} onClick={() => setDel(t)} className="rounded p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-rose-300">
                    <Trash2 className="size-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!del}
        title={`Delete ${del?.name}?`}
        body={<p>The link is removed from the Apps page. The tool itself is not touched.</p>}
        confirmLabel="Delete tool"
        busy={remove.isPending}
        onConfirm={() => del && remove.mutate(del.id)}
        onCancel={() => setDel(null)}
      />
    </section>
  );
}
