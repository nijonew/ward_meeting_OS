import type { SupabaseClient } from "@supabase/supabase-js";
import { candidateDatesForCadence, readCadenceFields, type CadenceShape } from "@/lib/data/cadence";
import { getMountainTimeNow } from "@/lib/data/timezone";

export interface WardEventScheduleRule {
  id: string;
  cadence: CadenceShape;
  nth_occurrence: number | null;
  day_of_week: number | null;
  anchor_nth_occurrence: number | null;
  anchor_day_of_week: number | null;
  offset_days: number | null;
  event_time: string | null;
  title: string;
  location: string | null;
  active: boolean;
}

export async function getWardEventScheduleRules(supabase: SupabaseClient): Promise<WardEventScheduleRule[]> {
  const { data, error } = await supabase
    .from("ward_event_schedule_rules")
    .select(
      "id, cadence, nth_occurrence, day_of_week, anchor_nth_occurrence, anchor_day_of_week, offset_days, event_time, title, location, active"
    )
    .order("title");

  if (error) throw new Error("Could not load ward event rules.");
  return data as WardEventScheduleRule[];
}

type ActionResult = { success: true } | { error: string };

function readRuleFields(formData: FormData) {
  const cadenceFields = readCadenceFields(formData);
  if ("error" in cadenceFields) return cadenceFields;

  const title = String(formData.get("title") ?? "").trim();
  if (!title) {
    return { error: "Title is required." };
  }

  const event_time = String(formData.get("event_time") ?? "") || null;
  const location = String(formData.get("location") ?? "").trim() || null;

  return { ...cadenceFields, title, event_time, location };
}

export async function addWardEventScheduleRule(supabase: SupabaseClient, formData: FormData): Promise<ActionResult> {
  const fields = readRuleFields(formData);
  if ("error" in fields) return fields;

  const { error } = await supabase.from("ward_event_schedule_rules").insert(fields);
  if (error) return { error: error.message };
  return { success: true };
}

export async function updateWardEventScheduleRule(supabase: SupabaseClient, id: string, formData: FormData): Promise<ActionResult> {
  const fields = readRuleFields(formData);
  if ("error" in fields) return fields;

  const { error } = await supabase.from("ward_event_schedule_rules").update(fields).eq("id", id);
  if (error) return { error: error.message };
  return { success: true };
}

export async function deleteWardEventScheduleRule(supabase: SupabaseClient, id: string): Promise<ActionResult> {
  const { error } = await supabase.from("ward_event_schedule_rules").delete().eq("id", id);
  if (error) return { error: error.message };
  return { success: true };
}

export async function setWardEventScheduleRuleActive(supabase: SupabaseClient, id: string, active: boolean): Promise<ActionResult> {
  const { error } = await supabase.from("ward_event_schedule_rules").update({ active }).eq("id", id);
  if (error) return { error: error.message };
  return { success: true };
}

export interface GenerateResult {
  created: number;
  skippedExisting: number;
}

/**
 * For every active rule, computes matching dates from today through
 * throughDateISO (inclusive), creates any ward_events rows that don't
 * already exist for that rule's title on that date. Matches the exact
 * pattern of generateMeetingsFromRules (lib/data/meeting-schedule.ts)
 * -- safe to re-run, existing rows are never duplicated. Published
 * immediately, matching how a manually added event is published
 * immediately (see app/ward-events/actions.ts).
 */
export async function generateWardEventsFromRules(supabase: SupabaseClient, throughDateISO: string): Promise<GenerateResult | { error: string }> {

  const today = new Date(`${getMountainTimeNow().dateIso}T00:00:00`);
  const through = new Date(`${throughDateISO}T00:00:00`);
  if (!Number.isFinite(through.getTime()) || through < today) return { error: "Choose an end date on or after today." };
  const rules = (await getWardEventScheduleRules(supabase)).filter((rule) => rule.active);
  const candidates = rules.flatMap((rule) => candidateDatesForCadence(today, through, rule.cadence, rule)
    .map((date) => ({ event_date: date, event_time: rule.event_time, title: rule.title, location: rule.location })));
  if (!candidates.length) return { created: 0, skippedExisting: 0 };
  const { data, error } = await supabase.rpc("generate_ward_event_rows", { p_candidates: candidates });
  return error ? { error: "Could not generate ward events." } : { created: data as number, skippedExisting: candidates.length - Number(data) };
}
