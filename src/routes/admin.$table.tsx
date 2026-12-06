import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { AdminGrid } from "@/src/features/admin/admin-grid";
import { adminGridQuery } from "@/src/features/admin/admin-grid.queries";

export const Route = createFileRoute("/admin/$table")({
  loader: async ({ location, context, params }) => {
    const data = await context.queryClient.fetchQuery(adminGridQuery({ table: params.table, workspace: "admin" }));
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
    if (data.status === "missing") throw notFound();
  },
  component: TablePage,
});

function TablePage() {
  return <AdminGrid table={Route.useParams().table} workspace="admin" />;
}
