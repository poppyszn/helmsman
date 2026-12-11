import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Check, ChevronRight } from "lucide-react";
import { api, useMe, type AccessRequest, type Agent } from "@/lib/api";
import { spring, stagger } from "@/lib/motion";
import { visibleNavItems } from "@/lib/nav";
import { SETTINGS_GROUPS } from "@/components/SettingsLayout";

const DESCRIPTION: Record<string, string> = {
  "nav-users": "Everyone who has signed in, and who is an admin.",
  "nav-bindings": "Roles for people and teams, per app and environment.",
  "nav-catalog": "The apps and environments Helmsman knows about.",
  "nav-agents": "The servers that report containers and run restarts.",
  "nav-github": "Organizations, and the GitHub App behind deployments.",
  "nav-integrations": "Log history and other optional services.",
  "nav-notifications": "Email and webhook alerts for status changes.",
  "nav-audit": "Every action, kept for good.",
  "nav-doctor": "Checks that everything is wired up correctly.",
};

/** The start of Settings: what needs doing first, then a way into every section. */
export default function SettingsHome() {
  const { data: me } = useMe();
  const requests = useQuery<AccessRequest[]>({ queryKey: ["access-requests"], queryFn: () => api("/api/admin/access-requests"), enabled: !!me?.can.admin });
  const agents = useQuery<Agent[]>({ queryKey: ["agents"], queryFn: () => api("/api/admin/agents"), enabled: !!me?.can.agents });
  const items = visibleNavItems(me);

  const todo: { text: string; to: string }[] = [];
  const waiting = requests.data?.length ?? 0;
  if (waiting > 0) todo.push({ text: `${waiting} ${waiting === 1 ? "person is" : "people are"} waiting for access`, to: "/admin/bindings" });
  for (const a of agents.data ?? []) {
    if (a.revoked_at) continue;
    if (a.alert) todo.push({ text: `Agent ${a.name} raised an alert: ${a.alert}`, to: "/admin/agents" });
    else if (a.joined && !a.online) todo.push({ text: `Agent ${a.name} is offline`, to: "/admin/agents" });
    else if (!a.joined) todo.push({ text: `Agent ${a.name} has not connected yet`, to: "/admin/agents" });
    else if (a.outdated) todo.push({ text: `Agent ${a.name} is out of date`, to: "/admin/agents" });
  }

  let n = 0;
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-[13px] text-zinc-500">Manage who can use Helmsman, what it watches and how it tells you.</p>
      </div>

      <section aria-label="Needs attention" className="space-y-3 rounded-2xl bg-surface-1 p-5 shadow-[var(--shadow-raised)]">
        <h2 className="text-xs font-medium text-zinc-500">Needs attention</h2>
        {todo.length === 0 ? (
          <p className="flex items-center gap-2 text-[13px] text-zinc-400">
            <Check className="size-4 text-healthy" strokeWidth={2} /> Everything is set up and connected.
          </p>
        ) : (
          <ul className="space-y-1">
            {todo.map((t) => (
              <li key={t.text}>
                <Link to={t.to} className="group flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] transition-colors hover:bg-surface-2">
                  <span aria-hidden className="size-2 shrink-0 rounded-full bg-degraded" />
                  <span className="flex-1">{t.text}</span>
                  <ChevronRight className="size-4 text-zinc-600 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-300" strokeWidth={1.75} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {SETTINGS_GROUPS.map((g) => {
        const list = g.ids.map((id) => items.find((i) => i.id === id)).filter((i): i is (typeof items)[number] => !!i);
        if (list.length === 0) return null;
        return (
          <section key={g.label} aria-label={g.label} className="space-y-3">
            <h2 className="px-1 text-xs font-medium text-zinc-500">{g.label}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {list.map((item) => (
                <motion.div key={item.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.list, ...stagger(n++) }}>
                  <Link to={item.to} className="group flex items-start gap-3.5 rounded-2xl bg-surface-1 p-4 shadow-[var(--shadow-raised)] transition-colors hover:bg-surface-2">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-3 text-zinc-400 transition-colors group-hover:text-accent">
                      <item.icon className="size-[18px]" strokeWidth={1.75} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold">{item.title}</span>
                      <span className="block text-[13px] text-zinc-500">{DESCRIPTION[item.id]}</span>
                    </span>
                  </Link>
                </motion.div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
