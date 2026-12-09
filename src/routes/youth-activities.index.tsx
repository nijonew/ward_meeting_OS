import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { youthActivityAccessQuery } from "@/src/features/youth-activities/youth-activity-view.queries";
import { YouthActivityLinks, youthActivityLinkClass } from "@/src/features/youth-activities/youth-activity-links";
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
      <h1 className="font-display text-display-l">Youth activities</h1>
      {data.status !== "ready" ? <p>An admin needs to verify your account before you can see youth activities.</p> : (
        <ul className="grid gap-2">
          <YouthActivityLinks readonly={search.readonly} />
          {data.canManage && !search.readonly && (
            <li><Link to="/youth-activities/manage" className={youthActivityLinkClass}>Manage youth activities</Link></li>
          )}
        </ul>
      )}
    </section>
  );
}
