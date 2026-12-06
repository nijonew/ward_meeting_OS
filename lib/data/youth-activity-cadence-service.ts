import type { SupabaseClient } from "@supabase/supabase-js";
import { candidateDatesForCadence, readCadenceFields, type CadenceShape } from "@/lib/data/cadence";
import { YOUTH_ACTIVITY_GROUPS } from "./youth-activity-constants";
import { getMountainTimeNow } from "@/lib/data/timezone";

/**
 * A general, user-configurable cadence-rule engine for Youth Activities
 * -- same mechanism as /meeting-schedule, applied here. Deliberately
 * separate from lib/data/youth-activity-schedule.ts, which is a
 * different, unrelated feature (a fixed nth-Wednesday rotation across
 * the three "combined week" activities, backed by
 * youth_activity_rotations/youth_activity_rotation_members) that
 * happened to be named the same thing independently -- this file is
 * named -cadence-rules to keep the two apart. Both are legitimate and
 * coexist: this one is "don't re-enter a recurring activity every
 * week"; that one is "which combined group meets this Wednesday."
 */

export interface YouthActivityScheduleRule {
  id: string;
  cadence: CadenceShape;
  nth_occurrence: number | null;
  day_of_week: number | null;
  anchor_nth_occurrence: number | null;
  anchor_day_of_week: number | null;
  offset_days: number | null;
  activity_time: string | null;
  title: string;
  group_name: string;
  development_category: string | null;
  location: string | null;
  active: boolean;
}

export async function getYouthActivityScheduleRules(supabase: SupabaseClient): Promise<YouthActivityScheduleRule[]> {
  const { data, error } = await supabase
    .from("youth_activity_schedule_rules")
    .select(
      "id, cadence, nth_occurrence, day_of_week, anchor_nth_occurrence, anchor_day_of_week, offset_days, activity_time, title, group_name, development_category, location, active"
    )
    .order("group_name");

  if (error) throw new Error("Could not load youth activity rules.");
  return data as YouthActivityScheduleRule[];
}

type ActionResult = { success: true } | { error: string };

function readRuleFields(formData: FormData) {
  const cadenceFields = readCadenceFields(formData);
  if ("error" in cadenceFields) return cadenceFields;

  const title = String(formData.get("title") ?? "").trim();
  const group_name = String(formData.get("group_name") ?? "");
  if (!title || !group_name) {
    return { error: "Title and group are required." };
  }

  if (!YOUTH_ACTIVITY_GROUPS.some(({ value }) => value === group_name)) return { error: "Choose a valid group." };

  const activity_time = String(formData.get("activity_time") ?? "") || null;
  const development_category = String(formData.get("development_category") ?? "") || null;
  const location = String(formData.get("location") ?? "").trim() || null;

  return { ...cadenceFields, title, group_name, activity_time, development_category, location };
}

export async function addYouthActivityScheduleRule(supabase: SupabaseClient, formData: FormData): Promise<ActionResult> {
  const fields = readRuleFields(formData);
  if ("error" in fields) return fields;

  const { error } = await supabase.from("youth_activity_schedule_rules").insert(fields);
  if (error) return { error: error.message };
  return { success: true };
}

export async function updateYouthActivityScheduleRule(supabase: SupabaseClient, id: string, formData: FormData): Promise<ActionResult> {
  const fields = readRuleFields(formData);
  if ("error" in fields) return fields;

  const { error } = await supabase.from("youth_activity_schedule_rules").update(fields).eq("id", id);
  if (error) return { error: error.message };
  return { success: true };
}

export async function deleteYouthActivityScheduleRule(supabase: SupabaseClient, id: string): Promise<ActionResult> {
  const { error } = await supabase.from("youth_activity_schedule_rules").delete().eq("id", id);
  if (error) return { error: error.message };
  return { success: true };
}

export async function setYouthActivityScheduleRuleActive(supabase: SupabaseClient, id: string, active: boolean): Promise<ActionResult> {
  const { error } = await supabase.from("youth_activity_schedule_rules").update({ active }).eq("id", id);
  if (error) return { error: error.message };
  return { success: true };
}

export interface GenerateResult {
  created: number;
  skippedExisting: number;
}

/**
 * For every active rule, computes matching dates from today through
 * throughDateISO (inclusive), creates any youth_activities rows that
 * don't already exist for that rule's title + group on that date.
 * Matches the exact pattern of generateMeetingsFromRules
 * (lib/data/meeting-schedule.ts) -- safe to re-run, existing rows are
 * never duplicated. Published immediately, matching how a manually
 * added activity is published immediately (see
 * app/youth-activities/actions.ts).
 */
export async function generateYouthActivitiesFromRules(supabase: SupabaseClient, throughDateISO: string): Promise<GenerateResult | { error: string }> {

  const rules = (await getYouthActivityScheduleRules(supabase)).filter((r) => r.active);
  if (rules.length === 0) return { created: 0, skippedExisting: 0 };

  // Mountain Time, not the server's own UTC clock (2026-10-20 bugfix) --
  // see lib/data/meeting-schedule.ts's generateMeetingsFromRules for why.
  const today = new Date(`${getMountainTimeNow().dateIso}T00:00:00`);
  const through = new Date(`${throughDateISO}T00:00:00`);
  if (through < today) return { error: "The end date must be in the future." };

  let created = 0;
  let skippedExisting = 0;

  for (const rule of rules) {
    const candidateDates = candidateDatesForCadence(today, through, rule.cadence, rule);
    if (candidateDates.length === 0) continue;

    const { data: existing, error: lookupError } = await supabase
      .from("youth_activities")
      .select("activity_date")
      .eq("title", rule.title)
      .eq("group_name", rule.group_name)
      .in("activity_date", candidateDates);
    if (lookupError) return { error: "Could not check for existing activities." };
    const existingDates = new Set(((existing ?? []) as { activity_date: string }[]).map((a) => a.activity_date));

    const toCreate = candidateDates.filter((d) => !existingDates.has(d));
    skippedExisting += candidateDates.length - toCreate.length;
    if (toCreate.length === 0) continue;

    const { error } = await supabase.from("youth_activities").insert(
      toCreate.map((activity_date) => ({
        activity_date,
        activity_time: rule.activity_time,
        title: rule.title,
        group_name: rule.group_name,
        development_category: rule.development_category,
        location: rule.location,
        status: "published",
      }))
    );

    if (error) return { error: error.message };
    created += toCreate.length;
  }

  return { created, skippedExisting };
}
