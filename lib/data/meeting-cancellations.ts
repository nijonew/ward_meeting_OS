import { applyMeetingCancellations, readMeetingCancellations, type MeetingCancellationRow } from "./meeting-cancellation-service";
import { createClient } from "@/lib/supabase/server";

export type { MeetingCancellationRow } from "./meeting-cancellation-service";

export async function getMeetingCancellations(): Promise<MeetingCancellationRow[]> {
  return readMeetingCancellations(await createClient());
}

type ActionResult = { success: true } | { error: string };

export async function addMeetingCancellation(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  const startDate = String(formData.get("start_date") ?? "");
  const endDate = String(formData.get("end_date") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const meetingTypeSlugs = formData.getAll("meeting_type_slugs").map(String);
  const cancelYouthActivities = formData.get("cancel_youth_activities") === "on";
  const cancelSecondHourClasses = formData.get("cancel_second_hour_classes") === "on";

  if (!startDate || !endDate || !reason) {
    return { error: "Date range and a reason are required." };
  }
  if (endDate < startDate) {
    return { error: "End date can't be before start date." };
  }
  if (meetingTypeSlugs.length === 0 && !cancelYouthActivities && !cancelSecondHourClasses) {
    return { error: "Choose at least one meeting type, cancel youth activities, or cancel second-hour classes." };
  }

  const { error } = await supabase.from("meeting_cancellations").insert({
    start_date: startDate,
    end_date: endDate,
    reason,
    meeting_type_slugs: meetingTypeSlugs,
    cancel_youth_activities: cancelYouthActivities,
    cancel_second_hour_classes: cancelSecondHourClasses,
  });

  if (error) return { error: error.message };
  return { success: true };
}

export async function deleteMeetingCancellation(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("meeting_cancellations").delete().eq("id", id);
  if (error) return { error: error.message };
  return { success: true };
}

export async function sweepMeetingCancellations(): Promise<void> {
  return applyMeetingCancellations(await createClient());
}
