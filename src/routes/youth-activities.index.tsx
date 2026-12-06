import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { activityPages, youthActivityAccessQuery } from "@/src/features/youth-activities/youth-activity-view.queries";
import { youthActivitySearch } from "@/src/features/youth-activities/youth-activities.functions";

export const Route = createFileRoute("/youth-activities/")({
  validateSearch: youthActivitySearch,
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(youthActivityAccessQuery);
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: YouthActivityIndex,
});

function YouthActivityIndex() {
  const search = Route.useSearch();
  const { data } = useSuspenseQuery(youthActivityAccessQuery);

  return (
    <section className="grid gap-4">
      <h1 className="font-display text-3xl">Youth activities</h1>
      {data.status !== "ready" ? <p>An admin needs to verify your account before you can see youth activities.</p> : (
        <ul className="grid gap-2">
          {Object.entries(activityPages).map(([view, { title }]) => (
            <li key={view}><Link to="/youth-activities/$view" params={{ view }} search={search}
              className="block rounded border border-rule bg-surface p-3">{title}</Link></li>
          ))}
          {data.canManage && !search.readonly && (
            <li><Link to="/youth-activities/manage" className="block rounded border border-rule bg-surface p-3">Manage youth activities</Link></li>
          )}
        </ul>
      )}
    </section>
  );
}
