import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { CollaborativeMeeting } from "../features/meetings/collaborative-meeting";
import { collaborativeQuery } from "../features/meetings/meeting.queries";

export const Route = createFileRoute("/meetings/$id/archived")({
  loader: async ({ location, context, params }) => {
    const result = await context.queryClient.fetchQuery(collaborativeQuery(params.id));
    if (result.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
    if (result.status === "missing") throw notFound();
  },
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "Meeting details" }] }),
  component: ArchivedMeeting,
});

function ArchivedMeeting() {
  const { id } = Route.useParams();
  return <CollaborativeMeeting id={id} />;
}
