import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Users, X } from "lucide-react";
import { envLabel } from "@/lib/envname";
import { api, type App } from "@/lib/api";
import { catalogEnvNames } from "@/lib/catalog";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/Segmented";
import { AccessRequests } from "@/pages/admin/AccessRequests";

type Binding = {
  id: number;
  subject_type: string;
  subject_name: string;
  role_name: string;
  app_id: string;
  env: string;
};
type Role = { id: number; name: string; permissions: string[] };

const selectField =
  "h-9 rounded-md bg-surface-2 px-3 text-xs text-zinc-100 font-mono focus:outline-none cursor-pointer";

export default function Bindings() {
  const qc = useQueryClient();
  const bindings = useQuery<Binding[]>({
    queryKey: ["bindings"],
    queryFn: () => api("/api/admin/bindings"),
  });
  const roles = useQuery<Role[]>({
    queryKey: ["roles"],
    queryFn: () => api("/api/admin/roles"),
  });
  const apps = useQuery<App[]>({
    queryKey: ["apps"],
    queryFn: () => api("/api/apps"),
  });

  const [form, setForm] = useState({
    subject_type: "user",
    subject: "",
    role_id: 0,
    app_id: "*",
    env: "*",
  });
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<"matrix" | "list">("matrix");
  const [formOpen, setFormOpen] = useState(false);

  const envNames = catalogEnvNames(apps.data ?? [], form.app_id);

  const create = useMutation({
    mutationFn: () =>
      api("/api/admin/bindings", {
        method: "POST",
        json: {
          ...form,
          role_id: form.role_id || roles.data?.[0]?.id,
        },
      }),
    onSuccess: () => {
      setErr(null);
      setForm({ ...form, subject: "" });
      qc.invalidateQueries({ queryKey: ["bindings"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const remove = useMutation({
    mutationFn: (id: number) =>
      api(`/api/admin/bindings/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["bindings"] }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Access & Roles</h1>
          <p className="mt-1 text-[13px] text-zinc-500">Who can do what, on which app and environment. Click an empty cell to grant access there.</p>
        </div>
        <Button onClick={() => setFormOpen((o) => !o)}>
          {formOpen ? <X className="size-4" strokeWidth={1.75} /> : <Plus className="size-4" strokeWidth={1.75} />}
          {formOpen ? "Close" : "Add access"}
        </Button>
      </div>

      <AccessRequests />

      {formOpen && (
      <Card className="animate-pop-in p-5">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <label className="text-xs font-mono font-medium text-zinc-400">
            Type<br />
            <select
              aria-label="Type"
              className={selectField}
              value={form.subject_type}
              onChange={(e) => setForm({ ...form, subject_type: e.target.value })}
            >
              <option value="user" className="bg-canvas text-fg">User</option>
              <option value="team" className="bg-canvas text-fg">Team</option>
            </select>
          </label>

          <label className="text-xs font-mono font-medium text-zinc-400">
            {form.subject_type === "user" ? "GitHub Login" : "org/team"}<br />
            <Input
              required
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              placeholder={form.subject_type === "user" ? "octocat" : "acme-corp/devs"}
              className="w-48 mt-1 font-mono text-xs h-9"
            />
          </label>

          <label className="text-xs font-mono font-medium text-zinc-400">
            Role<br />
            <select
              aria-label="Role"
              className={selectField}
              value={form.role_id}
              onChange={(e) => setForm({ ...form, role_id: Number(e.target.value) })}
            >
              {roles.data?.map((r) => (
                <option key={r.id} value={r.id} className="bg-canvas text-fg">
                  {r.name}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-mono font-medium text-zinc-400">
            App<br />
            <select
              aria-label="App"
              className={selectField}
              value={form.app_id}
              onChange={(e) => {
                const appId = e.target.value;
                const nextEnvs = catalogEnvNames(apps.data ?? [], appId);
                const keepEnv = form.env === "*" || form.env === "**" || nextEnvs.includes(form.env);
                setForm({ ...form, app_id: appId, env: keepEnv ? form.env : "*" });
              }}
            >
              <option value="*" className="bg-canvas text-fg">All apps</option>
              {apps.data?.map((a) => (
                <option key={a.id} value={a.id} className="bg-canvas text-fg">
                  {a.name}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-mono font-medium text-zinc-400">
            Environment<br />
            <select
              aria-label="Environment"
              className={selectField}
              value={form.env}
              onChange={(e) => setForm({ ...form, env: e.target.value })}
            >
              <option value="*" className="bg-canvas text-fg">All non-prod</option>
              <option value="**" className="bg-canvas text-fg">All, including prod</option>
              {envNames.map((n) => (
                <option key={n} value={n} className="bg-canvas text-fg">
                  {n}
                </option>
              ))}
            </select>
          </label>

          <Button type="submit" size="default" disabled={create.isPending}>
            {create.isPending ? "Adding..." : "Add binding"}
          </Button>
        </form>
        {err && (
          <p role="alert" className="mt-2.5 text-xs text-rose-400 font-mono">
            {err}
          </p>
        )}
      </Card>
      )}

      <Segmented id="access-view" label="View" value={view} onChange={setView} options={[{ value: "matrix", label: "By person" }, { value: "list", label: "All grants" }]} />

      {view === "matrix" ? (
        <Matrix
          bindings={bindings.data ?? []}
          apps={apps.data ?? []}
          onRemove={(id) => remove.mutate(id)}
          onAdd={(subject, subject_type, app_id) => {
            setForm({ ...form, subject, subject_type, app_id, env: "*" });
            setFormOpen(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      ) : (
      <Table>
        <thead>
          <Tr>
            <Th>Subject</Th>
            <Th>Role</Th>
            <Th>App</Th>
            <Th>Environment</Th>
            <Th className="text-right">Actions</Th>
          </Tr>
        </thead>
        <tbody>
          {bindings.data?.map((b) => (
            <Tr key={b.id}>
              <Td>
                <div className="font-mono text-sm font-semibold text-fg">
                  {b.subject_name}
                </div>
                <div className="text-xs text-zinc-500 font-mono">{b.subject_type}</div>
              </Td>
              <Td>
                <Badge tone="indigo">{b.role_name}</Badge>
              </Td>
              <Td className="text-[13px] text-zinc-300">
                {b.app_id === "*" ? "All apps" : <span className="font-mono">{b.app_id}</span>}
              </Td>
              <Td>
                <Badge tone={b.env === "prod" || b.env === "**" ? "prod" : "default"}>
                  {b.env === "*" ? "All non-production" : b.env === "**" ? "All, including production" : envLabel(b.env)}
                </Badge>
              </Td>
              <Td className="text-right">
                <button
                  onClick={() => remove.mutate(b.id)}
                  disabled={remove.isPending}
                  className="rounded-md p-1.5 text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                  title="Remove binding"
                >
                  <Trash2 className="size-4" strokeWidth={1.5} />
                </button>
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      )}
    </div>
  );
}

const scopeLabel = (env: string) => (env === "*" ? "All non-production" : env === "**" ? "All, including production" : envLabel(env));

/** Who has what, laid out as people down the side and apps across the top. */
function Matrix({ bindings, apps, onRemove, onAdd }: { bindings: Binding[]; apps: App[]; onRemove: (id: number) => void; onAdd: (subject: string, type: string, app: string) => void }) {
  const subjects = [...new Map(bindings.map((b) => [`${b.subject_type}:${b.subject_name}`, b])).values()].sort((a, b) => a.subject_name.localeCompare(b.subject_name));
  const columns = [{ id: "*", name: "All apps" }, ...apps.map((a) => ({ id: a.id, name: a.name }))];
  if (subjects.length === 0) return <p className="rounded-2xl bg-surface-1 p-8 text-center text-sm text-zinc-500">No one has been granted access yet.</p>;
  return (
    <div className="overflow-x-auto rounded-2xl bg-surface-1 shadow-[var(--shadow-raised)]">
      <table className="w-full min-w-max border-separate border-spacing-0 text-left">
        <thead>
          <tr className="text-xs font-medium text-zinc-500">
            <th scope="col" className="h-10 px-4 font-medium">Person or team</th>
            {columns.map((c) => (
              <th key={c.id} scope="col" className="h-10 px-4 font-medium">
                {c.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {subjects.map((s) => (
            <tr key={`${s.subject_type}:${s.subject_name}`} className="align-top">
              <th scope="row" className="px-4 py-3 text-left font-normal">
                <span className="flex items-center gap-2">
                  <span className="grid size-7 place-items-center rounded-full bg-surface-3 text-zinc-400">
                    <Users className="size-3.5" strokeWidth={1.75} />
                  </span>
                  <span>
                    <span className="block text-[13px] font-semibold">{s.subject_name}</span>
                    <span className="block text-xs text-zinc-500">{s.subject_type}</span>
                  </span>
                </span>
              </th>
              {columns.map((c) => {
                const cell = bindings.filter((b) => b.subject_type === s.subject_type && b.subject_name === s.subject_name && b.app_id === c.id);
                return (
                  <td key={c.id} className="px-4 py-3">
                    <div className="flex flex-col items-start gap-1.5">
                      {cell.map((b) => (
                        <span key={b.id} className="group/chip inline-flex items-center gap-1.5 rounded-lg bg-surface-3 py-1 pl-2.5 pr-1.5 text-xs">
                          <span className="font-medium text-accent">{b.role_name}</span>
                          <span className={b.env === "prod" || b.env === "**" ? "text-prod" : "text-zinc-400"}>{scopeLabel(b.env)}</span>
                          <button onClick={() => onRemove(b.id)} aria-label={`Remove ${b.role_name} for ${s.subject_name}`} className="rounded p-0.5 text-zinc-600 opacity-0 transition-opacity hover:text-down focus-visible:opacity-100 group-hover/chip:opacity-100">
                            <X className="size-3" strokeWidth={2} />
                          </button>
                        </span>
                      ))}
                      <button
                        onClick={() => onAdd(s.subject_name, s.subject_type, c.id)}
                        aria-label={`Grant ${s.subject_name} access to ${c.name}`}
                        className={`grid size-6 cursor-pointer place-items-center rounded-md text-zinc-600 transition-colors hover:bg-surface-3 hover:text-fg ${cell.length ? "" : "w-full max-w-16"}`}
                      >
                        <Plus className="size-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
