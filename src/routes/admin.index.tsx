import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { getAdminTableIndex } from "@/src/features/admin/admin-grid.functions";

const tablesQuery = queryOptions({ queryKey: ["admin-tables"], queryFn: () => getAdminTableIndex() });

export const Route = createFileRoute("/admin/")({
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(tablesQuery);
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: AdminTables,
});

function AdminTables() {
  const { data } = useSuspenseQuery(tablesQuery);
  const tables = data.status === "ready" ? data.tables : [];
  const tools = data.status === "ready" ? data.peopleTools : [];
  const grants = data.status === "ready" ? data.callingGrantTools : [];
  const templates = data.status === "ready" && data.canEditTemplates;
  return (
    <section className="grid gap-4">
      <h1 className="font-display text-display-l">Table admin</h1>
      {tables.length || tools.length || grants.length || templates ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {templates && <li><Link to="/admin/meeting-templates" search={{ type: undefined, format: undefined }}
            className="block rounded border border-rule bg-surface p-3">Default meeting templates</Link></li>}
          {grants.map(({ label, to }) => (
            <li key={to}><Link to={to} className="block rounded border border-rule bg-surface p-3">{label}</Link></li>
          ))}
          {tools.map(({ label, to }) => (
            <li key={to}><Link to={to} className="block rounded border border-rule bg-surface p-3">{label}</Link></li>
          ))}
          {tables.map(({ table, label }) => (
            <li key={table}><Link to="/admin/$table" params={{ table }} preload={false}
              className="block rounded border border-rule bg-surface p-3">{label}</Link></li>
          ))}
        </ul>
      ) : <p>Your account doesn’t have access to any admin tables.</p>}
    </section>
  );
}
