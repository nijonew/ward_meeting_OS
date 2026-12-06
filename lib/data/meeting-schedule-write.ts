import type { SupabaseClient } from "@supabase/supabase-js";
import { readCadenceFields } from "./cadence";

type ScheduleWriteResult = { success: true } | { error: string };

export async function saveMeetingScheduleRule(
  supabase: SupabaseClient, form: FormData, id?: string,
): Promise<ScheduleWriteResult> {
  const slug = String(form.get("meeting_type_id") ?? "");
  if (!slug) return { error: "Choose a meeting type." };

  const cadence = readCadenceFields(form);
  if ("error" in cadence) return cadence;
  const time = String(form.get("time_of_day") ?? "");
  const minutes = Number(form.get("duration_minutes"));
  if (!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time)) return { error: "Enter a valid meeting time." };
  if (!Number.isInteger(minutes) || minutes < 5 || minutes % 5 !== 0 || minutes > 1440) {
    return { error: "Enter a duration from 5 to 1440 minutes in 5-minute increments." };
  }

  const { data: type } = await supabase.from("meeting_types").select("id").eq("slug", slug).maybeSingle();
  if (!type) return { error: "Unknown meeting type." };
  const fields = { ...cadence, meeting_type_id: type.id, time_of_day: time, duration_minutes: minutes };
  const query = supabase.from("meeting_schedule_rules");
  const { data, error } = await (id ? query.update(fields).eq("id", id) : query.insert(fields)).select("id").maybeSingle();
  return error || !data ? { error: "Could not save the meeting rule." } : { success: true };
}

export async function removeMeetingScheduleRule(supabase: SupabaseClient, id: string): Promise<ScheduleWriteResult> {
  const { error } = await supabase.from("meeting_schedule_rules").delete().eq("id", id);
  return error ? { error: "Could not delete the meeting rule." } : { success: true };
}

export async function setMeetingScheduleRuleActive(supabase: SupabaseClient, id: string, active: boolean): Promise<ScheduleWriteResult> {
  const { data, error } = await supabase.from("meeting_schedule_rules").update({ active }).eq("id", id).select("id").maybeSingle();
  return error || !data ? { error: "Could not update the meeting rule." } : { success: true };
}
