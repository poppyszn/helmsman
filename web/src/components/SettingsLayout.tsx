import { LayoutDashboard } from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";
import { motion } from "motion/react";
import { spring } from "@/lib/motion";
import { useMe } from "@/lib/api";
import { visibleNavItems } from "@/lib/nav";

/** The settings pages in the groups an admin thinks in. Anything the person cannot reach is left out. */
export const SETTINGS_GROUPS: { label: string; ids: string[] }[] = [
  { label: "People", ids: ["nav-users", "nav-bindings"] },
  { label: "Platform", ids: ["nav-catalog", "nav-agents", "nav-github", "nav-integrations"] },
  { label: "Alerts", ids: ["nav-notifications"] },
  { label: "Security", ids: ["nav-audit", "nav-doctor"] },
];

/** Every settings page shares one frame: a title and a sub-navigation on the left, the page on the right. */
export default function SettingsLayout() {
  const { data: me } = useMe();
  const items = visibleNavItems(me);
  const groups = SETTINGS_GROUPS.map((g) => ({ ...g, items: g.ids.map((id) => items.find((i) => i.id === id)).filter((i): i is (typeof items)[number] => !!i) })).filter((g) => g.items.length > 0);

  return (
    <div className="grid gap-8 lg:grid-cols-[200px_minmax(0,1fr)]">
      <aside className="lg:sticky lg:top-4 lg:self-start">
        <p className="mb-4 text-xl font-semibold tracking-tight">Settings</p>
        <nav aria-label="Settings" className="flex gap-6 overflow-x-auto lg:block lg:space-y-6">
          <div className="min-w-max">
            <NavLink to="/admin" end className="group relative block rounded-lg outline-offset-0">
              {({ isActive }) => (
                <>
                  {isActive && <motion.span layoutId="settings-indicator" transition={spring.indicator} className="absolute inset-0 rounded-lg bg-surface-2" />}
                  <span className={`relative flex items-center gap-2.5 px-3 py-1.5 text-[13px] font-medium transition-colors ${isActive ? "text-fg" : "text-zinc-400 group-hover:text-fg"}`}>
                    <LayoutDashboard className={`size-4 shrink-0 ${isActive ? "text-accent" : ""}`} strokeWidth={1.75} />
                    Overview
                  </span>
                </>
              )}
            </NavLink>
          </div>
          {groups.map((g) => (
            <div key={g.label} className="min-w-max space-y-0.5">
              <div className="px-3 pb-1.5 text-xs font-medium text-zinc-500">{g.label}</div>
              {g.items.map((item) => (
                <NavLink key={item.id} to={item.to} className="group relative block rounded-lg outline-offset-0">
                  {({ isActive }) => (
                    <>
                      {isActive && <motion.span layoutId="settings-indicator" transition={spring.indicator} className="absolute inset-0 rounded-lg bg-surface-2" />}
                      <span className={`relative flex items-center gap-2.5 px-3 py-1.5 text-[13px] font-medium transition-colors ${isActive ? "text-fg" : "text-zinc-400 group-hover:text-fg"}`}>
                        <item.icon className={`size-4 shrink-0 ${isActive ? "text-accent" : ""}`} strokeWidth={1.75} />
                        {item.title}
                      </span>
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">
        <Outlet />
      </div>
    </div>
  );
}
