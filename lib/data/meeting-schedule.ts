import { readScheduleRules, generateScheduledMeetings, maintainUpcomingMeetings, type ScheduleRule } from "./meeting-schedule-service";
import { createClient } from "@/lib/supabase/server";
import { removeMeetingScheduleRule, saveMeetingScheduleRule, setMeetingScheduleRuleActive } from "./meeting-schedule-write";

export type { ScheduleRule } from "./meeting-schedule-service";

export async function getScheduleRules(): Promise<ScheduleRule[]> {
  return readScheduleRules(await createClient());
}

export async function addScheduleRule(formData: FormData) {
  return saveMeetingScheduleRule(await createClient(), formData);
}

export async function updateScheduleRule(id: string, formData: FormData) {
  return saveMeetingScheduleRule(await createClient(), formData, id);
}

export async function deleteScheduleRule(id: string) {
  return removeMeetingScheduleRule(await createClient(), id);
}

export async function toggleScheduleRuleActive(id: string, active: boolean) {
  return setMeetingScheduleRuleActive(await createClient(), id, !active);
}

export type { GenerateResult } from "./meeting-schedule-service";

export async function generateMeetingsFromRules(throughDateISO: string) {
  return generateScheduledMeetings(await createClient(), throughDateISO);
}

export async function autoGenerateUpcomingMeetings() {
  return maintainUpcomingMeetings(await createClient());
}
