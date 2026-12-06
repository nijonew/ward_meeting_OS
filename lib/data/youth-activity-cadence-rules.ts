import { createClient } from "@/lib/supabase/server";
import * as service from "./youth-activity-cadence-service";
export type { YouthActivityScheduleRule, GenerateResult } from "./youth-activity-cadence-service";

export async function getYouthActivityScheduleRules() { return service.getYouthActivityScheduleRules(await createClient()); }
export async function addYouthActivityScheduleRule(form: FormData) { return service.addYouthActivityScheduleRule(await createClient(), form); }
export async function updateYouthActivityScheduleRule(id: string, form: FormData) { return service.updateYouthActivityScheduleRule(await createClient(), id, form); }
export async function deleteYouthActivityScheduleRule(id: string) { return service.deleteYouthActivityScheduleRule(await createClient(), id); }
export async function toggleYouthActivityScheduleRuleActive(id: string, active: boolean) { return service.setYouthActivityScheduleRuleActive(await createClient(), id, !active); }
export async function generateYouthActivitiesFromRules(through: string) { return service.generateYouthActivitiesFromRules(await createClient(), through); }
