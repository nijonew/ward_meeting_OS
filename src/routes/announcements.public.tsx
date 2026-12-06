import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AnnouncementList } from "@/components/announcements/AnnouncementList";
import { listPublicAnnouncements } from "../features/announcements/public-announcements.functions";

const announcementQuery = queryOptions({
  queryKey: ["announcements", "public"],
  queryFn: () => listPublicAnnouncements(),
});

export const Route = createFileRoute("/announcements/public")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData({ ...announcementQuery, revalidateIfStale: true });
  },
  head: () => ({ meta: [{ title: "Announcements" }] }),
  component: PublicAnnouncements,
});

function PublicAnnouncements() {
  const { data } = useSuspenseQuery(announcementQuery);
  return (
    <>
      <h1 className="font-display text-3xl">Announcements</h1>
      <AnnouncementList announcements={data} />
    </>
  );
}
