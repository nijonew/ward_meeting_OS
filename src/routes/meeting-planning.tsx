import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { meetingToolsQuery } from "@/src/features/meetings/meeting-tools.queries";

export const Route = createFileRoute("/meeting-planning")({
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(meetingToolsQuery);
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: MeetingPlanning,
});

function MeetingPlanning() {
  const { data } = useSuspenseQuery(meetingToolsQuery);
  return (
    <section className="grid gap-4">
      <h1 className="font-display text-display-l">Meeting planning</h1>
      {data.status === "ready" && data.tools.length ? (
        <ul className="grid gap-2">
          {data.tools.map(({ to, label }) => (
            <li key={to}><Link to={to} className="block rounded border border-rule bg-surface p-4 hover:bg-ink/5">{label}</Link></li>
          ))}
        </ul>
      ) : <p>Your account doesn’t have access to meeting planning.</p>}
    </section>
  );
}
