import { createFileRoute, redirect } from "@tanstack/react-router";
import { AnnouncementEditor } from "@/src/features/announcements/announcement-editor";
import { announcementEditorQuery } from "@/src/features/announcements/announcement.queries";

export const Route = createFileRoute("/announcements_/$id/edit")({
  loader: async ({ location, context, params }) => {
    const data = await context.queryClient.fetchQuery(announcementEditorQuery(params.id));
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: EditAnnouncement,
});

function EditAnnouncement() {
  const { id } = Route.useParams();
  return <AnnouncementEditor key={id} id={id} />;
}
