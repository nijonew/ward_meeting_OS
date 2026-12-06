import type { SupabaseClient } from "@supabase/supabase-js";
import { MEETING_TYPE_LABELS, type MeetingTypeSlug } from "@/lib/types";
import type { MeetingCancellationRow } from "./meeting-cancellation-service";

function validDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function parseCancellationWindow(form: FormData): Omit<MeetingCancellationRow, "id"> | { error: string } {
  const start_date = String(form.get("start_date") ?? "");
  const end_date = String(form.get("end_date") ?? "");
  const reason = String(form.get("reason") ?? "").trim();
  const slugs = [...new Set(form.getAll("meeting_type_slugs").map(String))];
  const cancel_youth_activities = form.get("cancel_youth_activities") === "on";
  const cancel_second_hour_classes = form.get("cancel_second_hour_classes") === "on";

  if (!validDate(start_date) || !validDate(end_date) || !reason) return { error: "Enter valid dates and a reason." };
  if (end_date < start_date) return { error: "The end date can’t be before the start date." };
  if (slugs.some((slug) => !Object.hasOwn(MEETING_TYPE_LABELS, slug))) return { error: "Choose valid meeting types." };
  if (!slugs.length && !cancel_youth_activities && !cancel_second_hour_classes) {
    return { error: "Choose at least one meeting type, youth activities, or second-hour classes." };
  }
  return { start_date, end_date, reason, meeting_type_slugs: slugs as MeetingTypeSlug[], cancel_youth_activities, cancel_second_hour_classes };
}

export async function insertCancellationWindow(supabase: SupabaseClient, window: Omit<MeetingCancellationRow, "id">) {
  const { error } = await supabase.from("meeting_cancellations").insert(window);
  return error ? { error: "Could not save the cancellation window." } : { success: true as const };
}

export async function removeCancellationWindow(supabase: SupabaseClient, id: string) {
  const { error } = await supabase.from("meeting_cancellations").delete().eq("id", id);
  return error ? { error: "Could not remove the cancellation window." } : { success: true as const };
}
