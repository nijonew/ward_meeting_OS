import { createFileRoute, redirect } from "@tanstack/react-router";
import { teachingPageQuery, TeachingPage } from "@/src/features/teaching/teaching-page";
import { teachingSearch } from "@/src/features/teaching/teaching.functions";

const mode = "adult-view";

export const Route = createFileRoute("/adult-teaching-lessons")({
  validateSearch: teachingSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ location, context, deps }) => {
    const data = await context.queryClient.fetchQuery(teachingPageQuery(mode, deps));
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: Schedule,
});

function Schedule() {
  return <TeachingPage mode={mode} search={Route.useSearch()} />;
}
