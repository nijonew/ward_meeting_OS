import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import { TemplateEditor } from "@/src/features/meetings/template-editor";
import { meetingAgendaTemplateQuery } from "@/src/features/meetings/templates.queries";

export const Route = createFileRoute("/meetings/$id/template")({
  loader: async ({ location, context, params }) => {
    const result = await context.queryClient.fetchQuery(meetingAgendaTemplateQuery(params.id));
    if (result.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
    if (result.status === "missing") throw notFound();
    if (result.status === "archived") throw redirect({ to: "/meetings/$id/archived", params });
  },
  component: MeetingAgendaElements,
});

function MeetingAgendaElements() {
  const params = Route.useParams();
  const query = meetingAgendaTemplateQuery(params.id);
  const { data } = useSuspenseQuery(query);
  return (
    <section className="grid gap-4">
      <Link to="/meetings/$id/planning" params={params} className="underline">Meeting planning</Link>
      <h1 className="font-display text-display-l">Agenda elements</h1>
      {data.status !== "ready" ? <p>You don’t have access to edit this agenda.</p> : (
        <>
          <p>{data.meeting.title}, {formatAnnouncementDate(data.meeting.date)}</p>
          {data.canEditDefaults && <Link to="/admin/meeting-templates" search={{ type: data.meeting.slug, format: undefined }}
            className="underline">Default templates</Link>}
          <TemplateEditor scope={{ meetingId: params.id }} queryKey={query.queryKey} included={data.included} available={data.available} />
        </>
      )}
    </section>
  );
}
