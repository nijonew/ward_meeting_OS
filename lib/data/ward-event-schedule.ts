import { createClient } from "@/lib/supabase/server";
import * as service from "./ward-event-schedule-service";

export type { GenerateResult, WardEventScheduleRule } from "./ward-event-schedule-service";

export async function getWardEventScheduleRules() {
  return service.getWardEventScheduleRules(await createClient());
}

export async function addWardEventScheduleRule(form: FormData) {
  return service.addWardEventScheduleRule(await createClient(), form);
}

export async function updateWardEventScheduleRule(id: string, form: FormData) {
  return service.updateWardEventScheduleRule(await createClient(), id, form);
}

export async function deleteWardEventScheduleRule(id: string) {
  return service.deleteWardEventScheduleRule(await createClient(), id);
}

export async function toggleWardEventScheduleRuleActive(id: string, active: boolean) {
  return service.setWardEventScheduleRuleActive(await createClient(), id, !active);
}

export async function generateWardEventsFromRules(through: string) {
  return service.generateWardEventsFromRules(await createClient(), through);
}
