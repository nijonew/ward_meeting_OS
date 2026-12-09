import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { callingQuery } from "@/src/features/callings/roster.queries";

export const Route = createFileRoute("/callings/$id")({
  loader: async ({ location, context, params }) => {
    const data = await context.queryClient.fetchQuery(callingQuery(params.id));
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
    if (data.status === "ready" && !data.calling) throw notFound();
  },
  component: Calling,
});

function Calling() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(callingQuery(id));
  return (
    <section className="grid gap-4">
      <Link to="/callings" className="underline">Callings</Link>
      {data.status !== "ready" ? <p>Your account doesn’t have access to manage callings.</p> : data.calling ? (
        <div className="rounded border border-rule bg-surface p-6">
          <h1 className="font-display text-display-l">{data.calling.name}</h1>
          <p className="text-ink-muted">Current holder: {data.calling.current_holder_name ?? "Vacant"}</p>
          {data.canPlanCallings && <Link to="/calling-planning" search={{ calling: id }} className="underline">View calling changes</Link>}
        </div>
      ) : <p>Could not find that calling.</p>}
    </section>
  );
}
