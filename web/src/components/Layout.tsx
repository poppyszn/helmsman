import * as React from "react";
import { Link, NavLink, Outlet, useNavigate, useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import {
  Anchor,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
} from "lucide-react";
import { spring } from "@/lib/motion";
import { useTheme } from "@/lib/theme";
import { api, useMe } from "@/lib/api";
import { signOut, visibleNavItems } from "@/lib/nav";
import { CommandPalette } from "@/components/CommandPalette";

type Crumb = { label: string; to?: string };

/** The path as clickable steps: every step that has a page of its own links to it, the last one is the page itself. */
function breadcrumbs(pathname: string): Crumb[] {
  const parts = pathname.split("/").filter(Boolean);
  const home: Crumb = { label: "helmsman", to: "/" };
  if (parts.length === 0) return [home, { label: "apps" }];
  if (parts[0] === "apps" && parts.length >= 2) {
    const app = `/apps/${parts[1]}`;
    const rest = parts.slice(2);
    return [
      home,
      { label: "apps", to: "/" },
      rest.length === 0 ? { label: parts[1] } : { label: parts[1], to: app },
      ...rest.map((p, i) => (i < rest.length - 1 ? { label: p, to: `${app}/${rest.slice(0, i + 1).join("/")}` } : { label: p })),
    ];
  }
  if (parts[0] === "admin" && parts.length >= 2) return [home, { label: "admin" }, { label: parts.slice(1).join(" / ") }];
  return [home, ...parts.map((p, i) => ({ label: p, ...(i < parts.length - 1 ? { to: "/" + parts.slice(0, i + 1).join("/") } : {}) }))];
}

/** One key per page: every path is its own page, except the views of one app (/apps/<app>/<env>/<tab>). */
const pageKey = (path: string) => {
  const m = /^\/apps\/([^/]+)/.exec(path);
  return m ? `/apps/${m[1]}` : path;
};

/** Workspace destinations sit on top; everything an admin manages sits under its own label. */
const WORKSPACE = new Set(["nav-apps", "nav-approvals"]);

export default function Layout() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const location = useLocation();
  const [theme, toggleTheme] = useTheme();
  const [collapsed, setCollapsed] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);

  const approvals = useQuery<{ runs: unknown[] }>({
    queryKey: ["approvals"],
    queryFn: () => api("/api/approvals"),
    enabled: !!me?.can.approve,
    refetchInterval: 15_000,
  });
  const pending = approvals.data?.runs.length ?? 0;

  if (!me) return null;

  const items = visibleNavItems(me);
  const workspace = items.filter((i) => WORKSPACE.has(i.id));
  const admin = items.filter((i) => !WORKSPACE.has(i.id));

  const renderItem = (item: (typeof items)[number]) => {
    const Icon = item.icon;
    return (
      <NavLink key={item.id} to={item.to} end={item.end} title={item.title} className="group relative block rounded-lg outline-offset-0">
        {({ isActive }) => (
          <>
            {isActive && (
              <motion.span
                layoutId="nav-indicator"
                transition={spring.indicator}
                className="absolute inset-0 rounded-lg bg-surface-3 shadow-[inset_0_0_0_1px_var(--line-strong)]"
              />
            )}
            <span
              className={`relative flex items-center gap-3 px-3 py-2 text-[13px] font-medium transition-colors ${
                isActive ? "text-fg" : "text-zinc-400 group-hover:text-fg"
              }`}
            >
              <Icon className={`size-4 shrink-0 ${isActive ? "text-accent" : ""}`} strokeWidth={1.75} />
              {!collapsed && <span>{item.title}</span>}
              {item.to === "/approvals" && !collapsed && pending > 0 && (
                <span className="ml-auto rounded-full bg-accent px-1.5 text-xs font-mono text-accent-fg">{pending}</span>
              )}
            </span>
          </>
        )}
      </NavLink>
    );
  };

  const crumbs = breadcrumbs(location.pathname);

  return (
    <div className="flex min-h-screen bg-canvas text-fg font-sans antialiased">
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />

      {/* Left navigation */}
      <aside
        className={`sticky top-0 z-30 flex h-screen select-none flex-col bg-surface-0 p-3 transition-[width] duration-200 ${
          collapsed ? "w-[68px]" : "w-60"
        }`}
        style={{ boxShadow: "inset -1px 0 0 var(--line)" }}
      >
        <div className="mb-5 flex h-11 items-center justify-between px-1.5">
          <Link to="/" className="flex items-center gap-2.5 font-semibold tracking-tight text-fg">
            <span className="grid size-7 place-items-center rounded-lg bg-accent text-accent-fg">
              <Anchor className="size-4" strokeWidth={2} />
            </span>
            {!collapsed && <span className="text-[15px] font-semibold tracking-tight">Helmsman</span>}
          </Link>
          <button
            onClick={() => setCollapsed(!collapsed)}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-surface-2 hover:text-fg"
          >
            {collapsed ? <PanelLeftOpen className="size-4" strokeWidth={1.75} /> : <PanelLeftClose className="size-4" strokeWidth={1.75} />}
          </button>
        </div>

        <nav aria-label="Main" className="flex-1 space-y-5 overflow-y-auto">
          <div className="space-y-0.5">{workspace.map(renderItem)}</div>
          {admin.length > 0 && (
            <div className="space-y-0.5">
              {!collapsed && <div className="px-3 pb-1.5 text-xs font-medium text-zinc-500">Admin</div>}
              {admin.map(renderItem)}
            </div>
          )}
        </nav>

        <div className="flex items-center justify-between gap-1 px-1.5 pt-3" style={{ boxShadow: "0 -1px 0 var(--line)" }}>
          {!collapsed && (
            <div className="flex min-w-0 items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-3 text-xs font-semibold uppercase text-fg">
                {me.user.login.slice(0, 1)}
              </span>
              <span className="truncate text-[13px] font-medium text-fg">{me.user.login}</span>
            </div>
          )}
          <div className="flex items-center">
            <button
              onClick={toggleTheme}
              title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-surface-2 hover:text-fg"
            >
              {theme === "dark" ? <Sun className="size-4" strokeWidth={1.75} /> : <Moon className="size-4" strokeWidth={1.75} />}
            </button>
            <button
              onClick={() => signOut(qc, nav)}
              title="Sign out"
              aria-label="Sign out"
              className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <LogOut className="size-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col px-8 py-4">
        <header className="mb-6 flex h-11 items-center justify-between">
          <nav aria-label="Breadcrumb">
            <ol className="flex items-center gap-2 text-[13px] text-zinc-500">
              {crumbs.map((c, i) => (
                <li key={`${c.label}-${i}`} className="flex items-center gap-2">
                  {i > 0 && (
                    <span className="text-zinc-600" aria-hidden>
                      /
                    </span>
                  )}
                  {c.to ? (
                    <Link to={c.to} className="text-zinc-400 transition-colors hover:text-fg">
                      {c.label}
                    </Link>
                  ) : (
                    <span className={i === crumbs.length - 1 ? "font-medium text-fg" : ""} aria-current={i === crumbs.length - 1 ? "page" : undefined}>
                      {c.label}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </nav>

          <button
            onClick={() => setPaletteOpen(true)}
            className="flex h-9 w-72 cursor-pointer select-none items-center gap-2.5 rounded-[9px] bg-surface-1 px-3 text-[13px] text-zinc-500 shadow-[inset_0_0_0_1px_var(--line-strong)] transition-colors hover:text-fg"
            title="Command palette (⌘K)"
          >
            <Search className="size-3.5" strokeWidth={1.75} />
            <span>Search apps, run commands</span>
            <kbd className="ml-auto rounded-[5px] bg-surface-3 px-1.5 py-0.5 font-mono text-xs text-zinc-300">⌘K</kbd>
          </button>
        </header>

        <main className="w-full max-w-6xl flex-1">
          {/* A new page springs up. Moving between environments or tabs inside one app keeps the page, so the key is the app. */}
          <motion.div key={pageKey(location.pathname)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring.page}>
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  );
}
