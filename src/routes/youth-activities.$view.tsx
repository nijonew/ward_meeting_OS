import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { YouthActivitiesPage } from "@/src/features/youth-activities/youth-activities-page";
import { activityPages, loadYouthActivityView } from "@/src/features/youth-activities/youth-activity-view.queries";
import { youthActivitySearch } from "@/src/features/youth-activities/youth-activities.functions";
import type { ActivityView } from "@/lib/data/activity-view-data";

export const Route = createFileRoute("/youth-activities/$view")({
  validateSearch: youthActivitySearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ location, context, deps, params }) => {
    if (!Object.hasOwn(activityPages, params.view)) throw notFound();
    const data = await loadYouthActivityView(context.queryClient, params.view as ActivityView, Boolean(deps.readonly));
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: ActivityViewPage,
});

function ActivityViewPage() {
  const { view } = Route.useParams();
  const { readonly } = Route.useSearch();
  return <YouthActivitiesPage view={view as ActivityView} readOnly={Boolean(readonly)} />;
}
