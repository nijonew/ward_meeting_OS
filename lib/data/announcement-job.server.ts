import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { archiveExpiredAnnouncements } from "./announcement-archive";

const headers = { "Cache-Control": "no-store" };

export async function handleAnnouncementSweep(request: Request, supabaseUrl: string | undefined): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  }

  try {
    const { archived, failed } = await archiveExpiredAnnouncements(createServiceRoleClient(supabaseUrl));
    if (failed) return Response.json({ error: "Some announcements could not be archived.", archived, failed }, { status: 500, headers });
    return Response.json({ ok: true, archived }, { headers });
  } catch (error) {
    console.error("Announcement sweep failed.", error);
    return Response.json({ error: "Could not archive announcements." }, { status: 500, headers });
  }
}
