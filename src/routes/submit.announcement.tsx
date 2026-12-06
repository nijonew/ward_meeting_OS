import { createFileRoute, redirect } from "@tanstack/react-router";
import { AnnouncementEditor } from "@/src/features/announcements/announcement-editor";
import { announcementEditorQuery } from "@/src/features/announcements/announcement.queries";

export const Route = createFileRoute("/submit/announcement")({
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(announcementEditorQuery());
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: () => <AnnouncementEditor />,
});
