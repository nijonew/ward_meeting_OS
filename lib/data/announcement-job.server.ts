import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { maintainUpcomingMeetings } from "./meeting-schedule-service";
import { applyMeetingCancellations } from "./meeting-cancellation-service";
import { sweepYouthActivityCancellations } from "./youth-activity-cancellation-service";
import { autoGenerateCombinedYouthActivities, fillYouthActivityPlaceholders } from "./youth-activity-schedule-service";
import { archiveExpiredAnnouncements } from "./announcement-archive";

async function maintainSchedules(supabase: ReturnType<typeof createServiceRoleClient>) {
  const generation = await Promise.allSettled([
    maintainUpcomingMeetings(supabase),
    autoGenerateCombinedYouthActivities(supabase),
  ]);
  await applyMeetingCancellations(supabase);

  const remaining = await Promise.allSettled([
    Promise.resolve(supabase.rpc("archive_completed_meetings")).then(({ error }) => {
      if (error) throw error;
    }),
    sweepYouthActivityCancellations(supabase).then(() => fillYouthActivityPlaceholders(supabase)),
  ]);
  const callingChanges = await supabase.rpc("place_ready_calling_changes");
  if (callingChanges.error) throw callingChanges.error;
  const errors = [...generation, ...remaining].flatMap((result) => result.status === "rejected" ? [result.reason] : []);
  if (errors.length) console.error("Schedule maintenance failed.", errors);
  return { callingChangesPlaced: callingChanges.data as number, scheduleFailed: errors.length > 0 };
}

const headers = { "Cache-Control": "no-store" };

export async function handleDailyMaintenance(request: Request, supabaseUrl: string | undefined): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  }

  try {
    const supabase = createServiceRoleClient(supabaseUrl);
    const [archive, schedules] = await Promise.allSettled([
      archiveExpiredAnnouncements(supabase),
      maintainSchedules(supabase),
    ]);
    if (archive.status === "rejected") console.error("Announcement sweep failed.", archive.reason);
    if (schedules.status === "rejected") console.error("Schedule maintenance failed.", schedules.reason);
    const archived = archive.status === "fulfilled" ? archive.value.archived : 0;
    const failed = archive.status === "fulfilled" ? archive.value.failed : null;
    const callingChangesPlaced = schedules.status === "fulfilled" ? schedules.value.callingChangesPlaced : null;
    if (failed !== 0 || schedules.status === "rejected" || schedules.value.scheduleFailed) {
      return Response.json({ error: "Some scheduled work failed.", archived, failed, callingChangesPlaced }, { status: 500, headers });
    }
    return Response.json({ ok: true, archived, callingChangesPlaced }, { headers });
  } catch (error) {
    console.error("Daily maintenance failed.", error);
    return Response.json({ error: "Could not run scheduled maintenance." }, { status: 500, headers });
  }
}
