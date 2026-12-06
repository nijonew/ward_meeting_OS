import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { AssignmentHistory, categories } from "@/src/features/speaker-prayer-history/history-page";

import { historyQuery } from "@/src/features/speaker-prayer-history/history.queries";

export const Route = createFileRoute("/speaker-prayer-history/$category")({
  loader: async ({ location, context, params }) => {
    if (!Object.hasOwn(categories, params.category)) throw notFound();
    const result = await context.queryClient.fetchQuery(historyQuery);
    if (result.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: HistoryCategory,
});

function HistoryCategory() {
  const section = Route.useParams().category as keyof typeof categories;
  return <AssignmentHistory key={section} section={section} />;
}
