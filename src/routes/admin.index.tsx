import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import type { ReactNode } from "react";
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

  // One flat, alphabetized list -- these used to render as four
  // separate, unsorted groups concatenated in a fixed order (templates,
  // then grants, then tools, then tables), which is what the user asked
  // to alphabetize, 2026-12-09. Nothing here reintroduces the earlier
  // three-section grouping that was deliberately dropped.
  const items: { key: string; label: string; node: ReactNode }[] = [
    ...(templates ? [{
      key: "templates",
      label: "Default meeting templates",
      node: <Link to="/admin/meeting-templates" search={{ type: undefined, format: undefined }}
        className="block rounded border border-rule bg-surface p-3">Default meeting templates</Link>,
    }] : []),
    ...grants.map(({ label, to }) => ({
      key: to, label, node: <Link to={to} className="block rounded border border-rule bg-surface p-3">{label}</Link>,
    })),
    ...tools.map(({ label, to }) => ({
      key: to, label, node: <Link to={to} className="block rounded border border-rule bg-surface p-3">{label}</Link>,
    })),
    ...tables.map(({ table, label }) => ({
      key: table, label,
      node: <Link to="/admin/$table" params={{ table }} preload={false}
        className="block rounded border border-rule bg-surface p-3">{label}</Link>,
    })),
  ].sort((a, b) => a.label.localeCompare(b.label));

  return (
    <section className="grid gap-4">
      <h1 className="font-display text-display-l">Table admin</h1>
      {items.length ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {items.map(({ key, node }) => <li key={key}>{node}</li>)}
        </ul>
      ) : <p>Your account doesn’t have access to any admin tables.</p>}
    </section>
  );
}
