import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { categories } from "@/src/features/speaker-prayer-history/history-page";
import { historyAccessQuery } from "@/src/features/speaker-prayer-history/history.queries";

export const Route = createFileRoute("/speaker-prayer-history/")({
  loader: async ({ location, context }) => {
    const status = await context.queryClient.fetchQuery(historyAccessQuery);
    if (status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: HistoryIndex,
});

function HistoryIndex() {
  const { data: status } = useSuspenseQuery(historyAccessQuery);
  return (
    <section className="grid gap-4">
      <h1 className="font-display text-display-l">Speaker and prayer history</h1>
      {status !== "ready" ? <p>Your account doesn’t have access to assignment history.</p> : (
        <ul className="grid gap-2">
          {Object.entries(categories).map(([category, { title }]) => (
            <li key={category}><Link to="/speaker-prayer-history/$category" params={{ category }} className="underline">{title}</Link></li>
          ))}
        </ul>
      )}
    </section>
  );
}
