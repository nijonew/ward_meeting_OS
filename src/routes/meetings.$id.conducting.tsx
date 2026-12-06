import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { Link, Navigate, createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { ConductingRowList } from "@/components/planning/ConductingRowList";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import { getConductingScript } from "../features/meetings/conducting.functions";

function conductingQuery(id: string) {
  return queryOptions({
    queryKey: ["meetings", id, "conducting"],
    queryFn: () => getConductingScript({ data: id }),
    staleTime: 0,
    refetchInterval: 8_000,
  });
}

export const Route = createFileRoute("/meetings/$id/conducting")({
  loader: async ({ context, params }) => {
    const result = await context.queryClient.fetchQuery(conductingQuery(params.id));
    if (result.status === "signed-out") throw redirect({ to: "/login", search: { error: undefined } });
    if (result.status === "denied") throw redirect({ to: "/meetings/$id/public", params });
    if (result.status === "missing") throw notFound();
  },
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "Conducting" }] }),
  component: ConductingPage,
});

function ConductingPage() {
  const { id } = Route.useParams();
  const { data, isRefetchError } = useSuspenseQuery(conductingQuery(id));
  if (data.status === "signed-out") return <Navigate to="/login" search={{ error: undefined }} />;
  if (data.status === "denied") return <Navigate to="/meetings/$id/public" params={{ id }} />;
  if (data.status === "missing") return <p>Could not load this meeting.</p>;

  const { script } = data;
  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-3xl">{script.meetingTitle}</h1>
        <p className="text-sm text-ink-muted">{formatAnnouncementDate(script.meetingDate)}</p>
      </div>
      <nav className="flex gap-4 text-sm underline" aria-label="Meeting views">
        {data.canPlan && <Link to="/meetings/$id/planning" params={{ id }}>Planning</Link>}
        <Link to="/meetings/$id/public" params={{ id }}>Public program</Link>
      </nav>
      {script.specialFormat !== "standard" && (
        <p className="rounded border border-accent/40 bg-surface px-4 py-3 text-sm">
          This meeting is flagged as <strong>{script.specialFormat.replace(/_/g, " ")}</strong>. Review the script before the meeting.
        </p>
      )}
      {isRefetchError && <p role="status">Couldn’t refresh the script. Showing the most recent version.</p>}
      <ConductingRowList rows={script.rows} />
    </section>
  );
}
