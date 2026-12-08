import { createFileRoute, redirect } from "@tanstack/react-router";
import { AdminGrid } from "@/src/features/admin/admin-grid";
import { adminGridQuery } from "@/src/features/admin/admin-grid.queries";

const table = "announcements";
const workspace = "announcements";

export const Route = createFileRoute("/announcements/grid")({
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(adminGridQuery({ table, workspace }));
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: () => <AdminGrid table={table} workspace={workspace} />,
});
