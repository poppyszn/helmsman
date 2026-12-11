import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Search, X } from "lucide-react";
import { api, formatTime, useMe } from "@/lib/api";
import { spring } from "@/lib/motion";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/Segmented";

type AuditEntry = {
  id: number;
  at: string;
  actor_type: string;
  actor_id: string;
  action: string;
  target: string | null;
  result: string;
  details: unknown;
};

/** The part of an action before the first dot: "action.restart" groups under "action". */
const area = (action: string) => action.split(".")[0];

export default function Audit() {
  const { data: me } = useMe();
  const { data = [], isPending } = useQuery<AuditEntry[]>({
    queryKey: ["audit"],
    queryFn: () => api("/api/admin/audit?limit=200"),
    refetchInterval: 15_000,
  });
  const [q, setQ] = React.useState("");
  const [result, setResult] = React.useState<"all" | "ok" | "failed">("all");
  const [kind, setKind] = React.useState("");
  const [openId, setOpenId] = React.useState<number | null>(null);

  if (isPending || !me) return <div className="py-20 font-mono text-xs text-zinc-500">loading audit trail...</div>;

  const tz = me.display_tz;
  const areas = [...new Set(data.map((a) => area(a.action)))].sort();
  const needle = q.trim().toLowerCase();
  const shown = data.filter(
    (a) =>
      (result === "all" || (result === "ok" ? a.result === "ok" : a.result !== "ok")) &&
      (!kind || area(a.action) === kind) &&
      (!needle || [a.actor_id, a.action, a.target ?? ""].some((v) => v.toLowerCase().includes(needle))),
  );
  const days: { day: string; items: AuditEntry[] }[] = [];
  for (const a of shown) {
    const day = formatTime(a.at, tz).split(",")[0];
    const last = days[days.length - 1];
    if (last && last.day === day) last.items.push(a);
    else days.push({ day, items: [a] });
  }
  const open = data.find((a) => a.id === openId) ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Audit log</h1>
        <p className="mt-1 text-[13px] text-zinc-500">Every sign-in, restart, change of access and agent action. Entries can never be edited or removed.</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="absolute left-3 top-3 size-3.5 text-zinc-500" strokeWidth={1.75} />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search who, what or which target..." className="h-9 pl-8" aria-label="Search the audit log" />
        </div>
        <select aria-label="Area" value={kind} onChange={(e) => setKind(e.target.value)} className="h-9 cursor-pointer rounded-[7px] bg-surface-2 px-3 text-[13px] text-fg focus:outline-none">
          <option value="">All areas</option>
          {areas.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <Segmented
          id="audit-result"
          label="Result"
          value={result}
          onChange={setResult}
          options={[
            { value: "all", label: "All" },
            { value: "ok", label: "Succeeded" },
            { value: "failed", label: "Failed" },
          ]}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 space-y-6">
          {days.length === 0 && <p className="rounded-2xl bg-surface-1 p-8 text-center text-sm text-zinc-500">No entries match.</p>}
          {days.map((d) => (
            <section key={d.day} aria-label={d.day} className="space-y-2">
              <h2 className="px-1 text-xs font-medium text-zinc-500">{d.day}</h2>
              <ul className="overflow-hidden rounded-2xl bg-surface-1 p-1.5 shadow-[var(--shadow-raised)]">
                {d.items.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(openId === a.id ? null : a.id)}
                      aria-pressed={openId === a.id}
                      className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-surface-2 ${openId === a.id ? "bg-surface-2" : ""}`}
                    >
                      <span aria-hidden className={`size-2 shrink-0 rounded-full ${a.result === "ok" ? "bg-healthy" : "bg-down"}`} />
                      <span className="w-24 shrink-0 font-mono text-xs text-zinc-500">{formatTime(a.at, tz).split(", ")[1] ?? ""}</span>
                      <span className="min-w-0 flex-1 truncate text-[13px]">
                        <span className="font-medium">{a.actor_id}</span> <span className="text-zinc-400">{a.action}</span>
                        {a.target && <span className="font-mono text-xs text-zinc-500"> {a.target}</span>}
                      </span>
                      {a.result !== "ok" && <span className="shrink-0 text-xs text-down">{a.result}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <AnimatePresence>
          {open && (
            <motion.aside
              key="detail"
              aria-label="Entry details"
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={spring.page}
              className="w-full space-y-4 self-start rounded-2xl bg-surface-1 p-5 shadow-[var(--shadow-raised)] xl:sticky xl:top-4 xl:w-80"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words text-[15px] font-semibold">{open.action}</p>
                  <p className={`text-xs ${open.result === "ok" ? "text-healthy" : "text-down"}`}>{open.result === "ok" ? "Succeeded" : open.result}</p>
                </div>
                <button onClick={() => setOpenId(null)} aria-label="Close details" className="rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-surface-3 hover:text-fg">
                  <X className="size-4" strokeWidth={1.75} />
                </button>
              </div>
              <dl className="space-y-3 text-[13px]">
                {[
                  ["When", formatTime(open.at, tz)],
                  ["Who", `${open.actor_id} (${open.actor_type})`],
                  ["Target", open.target || "none"],
                  ["Entry", `#${open.id}`],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs font-medium text-zinc-500">{k}</dt>
                    <dd className="break-words font-mono text-xs">{v}</dd>
                  </div>
                ))}
              </dl>
              <div>
                <p className="mb-1.5 text-xs font-medium text-zinc-500">Details</p>
                <pre className="max-h-72 overflow-auto rounded-xl bg-terminal p-3 font-mono text-xs leading-relaxed text-zinc-300">
                  {open.details ? JSON.stringify(open.details, null, 2) : "No further details."}
                </pre>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
