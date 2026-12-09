import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { YouthActivityLinks, youthActivityLinkClass } from "@/src/features/youth-activities/youth-activity-links";
import { youthActivityAccessQuery } from "@/src/features/youth-activities/youth-activity-view.queries";

export const Route = createFileRoute("/youth-activity-planning")({
  loader: async ({ location, context }) => {
    const access = await context.queryClient.fetchQuery(youthActivityAccessQuery);
    if (access.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  head: () => ({ meta: [{ title: "Youth activity planning" }] }),
  component: YouthActivityPlanning,
});

function YouthActivityPlanning() {
  const { data } = useSuspenseQuery(youthActivityAccessQuery);
  return (
    <section className="grid gap-4">
      <h1 className="font-display text-display-l">Youth activity planning</h1>
      {data.status === "ready" ? (
        <ul className="grid gap-2">
          <YouthActivityLinks />
          {data.canManage && (
            <>
              <li><Link to="/youth-activities/manage/rotations" className={youthActivityLinkClass}>Combined activity rotations</Link></li>
              <li><Link to="/youth-activity-cancellations" className={youthActivityLinkClass}>All-youth activity cancellations</Link></li>
            </>
          )}
        </ul>
      ) : <p>An admin needs to verify your account before you can see youth activities.</p>}
    </section>
  );
}
