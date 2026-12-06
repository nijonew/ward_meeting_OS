import { createFileRoute } from "@tanstack/react-router";
import { handleDailyMaintenance } from "@/lib/data/announcement-job.server";

export const Route = createFileRoute("/api/cron/sweep-announcements")({
  server: { handlers: { GET: ({ request }) => handleDailyMaintenance(request, process.env.SUPABASE_URL) } },
});
