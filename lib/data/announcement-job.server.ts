import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { applyMeetingCancellations } from "./meeting-cancellation-service";
import { sweepYouthActivityCancellations } from "./youth-activity-cancellation-service";
import { autoGenerateCombinedYouthActivities, fillYouthActivityPlaceholders } from "./youth-activity-schedule-service";
import { archiveExpiredAnnouncements } from "./announcement-archive";

async function prepareYouthActivities(supabase: ReturnType<typeof createServiceRoleClient>) {
  await autoGenerateCombinedYouthActivities(supabase);
  await applyMeetingCancellations(supabase);
  await sweepYouthActivityCancellations(supabase);
  await fillYouthActivityPlaceholders(supabase);
}

const headers = { "Cache-Control": "no-store" };

export async function handleDailyMaintenance(request: Request, supabaseUrl: string | undefined): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  }

  try {
    const supabase = createServiceRoleClient(supabaseUrl);
    const [archive, wardBusiness, youth] = await Promise.allSettled([
      archiveExpiredAnnouncements(supabase),
      Promise.resolve(supabase.rpc("place_ready_calling_changes")).then(({ data, error }) => {
        if (error) throw error;
        return data as number;
      }),
      prepareYouthActivities(supabase),
    ]);
    if (archive.status === "rejected") console.error("Announcement sweep failed.", archive.reason);
    if (wardBusiness.status === "rejected") console.error("Ward Business placement failed.", wardBusiness.reason);
    if (youth.status === "rejected") console.error("Youth activity maintenance failed.", youth.reason);
    const archived = archive.status === "fulfilled" ? archive.value.archived : 0;
    const failed = archive.status === "fulfilled" ? archive.value.failed : null;
    const callingChangesPlaced = wardBusiness.status === "fulfilled" ? wardBusiness.value : null;
    if (failed !== 0 || callingChangesPlaced === null || youth.status === "rejected") {
      return Response.json({ error: "Some scheduled work failed.", archived, failed, callingChangesPlaced }, { status: 500, headers });
    }
    return Response.json({ ok: true, archived, callingChangesPlaced }, { headers });
  } catch (error) {
    console.error("Daily maintenance failed.", error);
    return Response.json({ error: "Could not run scheduled maintenance." }, { status: 500, headers });
  }
}
