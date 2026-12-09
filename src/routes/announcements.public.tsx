import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AnnouncementList } from "@/components/announcements/AnnouncementList";
import { publicAnnouncementsQuery } from "../features/announcements/announcement.queries";

export const Route = createFileRoute("/announcements/public")({
  loader: async ({ context }) => {
    await context.queryClient.fetchQuery(publicAnnouncementsQuery);
  },
  head: () => ({ meta: [{ title: "Announcements" }] }),
  component: PublicAnnouncements,
});

function PublicAnnouncements() {
  const { data } = useSuspenseQuery(publicAnnouncementsQuery);
  return (
    <>
      <h1 className="font-display text-display-l">Announcements</h1>
      <AnnouncementList announcements={data} />
    </>
  );
}
