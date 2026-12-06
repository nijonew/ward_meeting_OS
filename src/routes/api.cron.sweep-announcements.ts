import { createFileRoute } from "@tanstack/react-router";
import { handleAnnouncementSweep } from "@/lib/data/announcement-job.server";

export const Route = createFileRoute("/api/cron/sweep-announcements")({
  server: { handlers: { GET: ({ request }) => handleAnnouncementSweep(request, process.env.SUPABASE_URL) } },
});
