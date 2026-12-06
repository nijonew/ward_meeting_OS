import { createFileRoute, redirect } from "@tanstack/react-router";
import { loadTeachingPage, TeachingPage } from "@/src/features/teaching/teaching-page";
import { teachingSearch } from "@/src/features/teaching/teaching.functions";

const mode = "youth-edit";

export const Route = createFileRoute("/youth-teaching-planning")({
  validateSearch: teachingSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ location, context, deps }) => {
    const data = await loadTeachingPage(context.queryClient, mode, deps);
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: Schedule,
});

function Schedule() {
  return <TeachingPage mode={mode} search={Route.useSearch()} />;
}
