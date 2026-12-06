import { createClient } from "@/lib/supabase/server";
import * as service from "./youth-activity-schedule-service";
export { ROTATION_KEYS, ROTATION_LABELS } from "./youth-activity-schedule-service";
export type { WeeklyActivityTypeRow, GenerateYouthActivitiesResult, YouthActivityRotationMonth, YouthActivityRotation, RotationKey } from "./youth-activity-schedule-service";

export async function getWeeklyActivityTypes() { return service.getWeeklyActivityTypes(await createClient()); }
export async function generateCombinedYouthActivities(through: string) { return service.generateCombinedYouthActivities(await createClient(), through); }
export async function autoGenerateCombinedYouthActivities() { return service.autoGenerateCombinedYouthActivities(await createClient()); }
export async function fillYouthActivityPlaceholders() { return service.fillYouthActivityPlaceholders(await createClient()); }
export async function getYouthActivityRotations() { return service.getYouthActivityRotations(await createClient()); }
