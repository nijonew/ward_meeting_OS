import { readScheduleRules, generateScheduledMeetings, maintainUpcomingMeetings, type ScheduleRule } from "./meeting-schedule-service";
import { createClient } from "@/lib/supabase/server";
import { readCadenceFields } from "@/lib/data/cadence";

export type { ScheduleRule } from "./meeting-schedule-service";

export async function getScheduleRules(): Promise<ScheduleRule[]> {
  return readScheduleRules(await createClient());
}

type ActionResult = { success: true } | { error: string };

/** Adds this rule type's own fields (time/duration) on top of the shared cadence fields. */
function readRuleFields(formData: FormData) {
  const cadenceFields = readCadenceFields(formData);
  if ("error" in cadenceFields) return cadenceFields;

  const time_of_day = String(formData.get("time_of_day") ?? "");
  const duration_minutes = Number(formData.get("duration_minutes"));
  if (!time_of_day || !duration_minutes) {
    return { error: "All fields are required." };
  }

  return { ...cadenceFields, time_of_day, duration_minutes };
}

export async function addScheduleRule(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();

  const meetingTypeSlug = String(formData.get("meeting_type_id") ?? "");
  if (!meetingTypeSlug) return { error: "Choose a meeting type." };

  const fields = readRuleFields(formData);
  if ("error" in fields) return fields;

  const { data: meetingType } = await supabase
    .from("meeting_types")
    .select("id")
    .eq("slug", meetingTypeSlug)
    .single();
  if (!meetingType) return { error: "Unknown meeting type." };

  const { error } = await supabase.from("meeting_schedule_rules").insert({
    meeting_type_id: meetingType.id,
    ...fields,
  });

  if (error) return { error: error.message };
  return { success: true };
}

export async function updateScheduleRule(id: string, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();

  const meetingTypeSlug = String(formData.get("meeting_type_id") ?? "");
  if (!meetingTypeSlug) return { error: "Choose a meeting type." };

  const fields = readRuleFields(formData);
  if ("error" in fields) return fields;

  const { data: meetingType } = await supabase
    .from("meeting_types")
    .select("id")
    .eq("slug", meetingTypeSlug)
    .single();
  if (!meetingType) return { error: "Unknown meeting type." };

  const { error } = await supabase
    .from("meeting_schedule_rules")
    .update({ meeting_type_id: meetingType.id, ...fields })
    .eq("id", id);

  if (error) return { error: error.message };
  return { success: true };
}

export async function deleteScheduleRule(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("meeting_schedule_rules").delete().eq("id", id);
  if (error) return { error: error.message };
  return { success: true };
}

export async function toggleScheduleRuleActive(id: string, active: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("meeting_schedule_rules").update({ active: !active }).eq("id", id);
  if (error) return { error: error.message };
  return { success: true };
}

export type { GenerateResult } from "./meeting-schedule-service";

export async function generateMeetingsFromRules(throughDateISO: string) {
  return generateScheduledMeetings(await createClient(), throughDateISO);
}

export async function autoGenerateUpcomingMeetings() {
  return maintainUpcomingMeetings(await createClient());
}
