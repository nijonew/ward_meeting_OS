import type { SupabaseClient } from "@supabase/supabase-js";
import { candidateDatesForCadence } from "./cadence";
import { getMountainTimeNow } from "./timezone";
import { initializePlannedMeeting } from "./meeting-creation";

export interface ScheduleRule {
  id: string;
  meeting_type_id: string;
  meeting_type_slug: string;
  meeting_type_name: string;
  cadence: "weekly" | "nth_weekday" | "relative";
  nth_occurrence: number | null;
  day_of_week: number | null; // 0=Sunday..6=Saturday
  anchor_nth_occurrence: number | null;
  anchor_day_of_week: number | null;
  offset_days: number | null;
  time_of_day: string; // "HH:MM:SS"
  duration_minutes: number;
  active: boolean;
}

export async function readScheduleRules(supabase: SupabaseClient, { strict = false } = {}): Promise<ScheduleRule[]> {
  const { data, error } = await supabase
    .from("meeting_schedule_rules")
    .select(
      "id, meeting_type_id, cadence, nth_occurrence, day_of_week, anchor_nth_occurrence, anchor_day_of_week, offset_days, time_of_day, duration_minutes, active, meeting_types(slug, name)"
    )
    .order("cadence");

  if (strict && error) throw new Error("Could not load meeting rules.");
  return ((data ?? []) as unknown[]).map((row) => {
    const r = row as {
      id: string;
      meeting_type_id: string;
      cadence: "weekly" | "nth_weekday" | "relative";
      nth_occurrence: number | null;
      day_of_week: number | null;
      anchor_nth_occurrence: number | null;
      anchor_day_of_week: number | null;
      offset_days: number | null;
      time_of_day: string;
      duration_minutes: number;
      active: boolean;
      meeting_types: { slug?: string; name?: string }[] | { slug?: string; name?: string } | null;
    };
    const meetingType = Array.isArray(r.meeting_types) ? r.meeting_types[0] : r.meeting_types;
    return {
      id: r.id,
      meeting_type_id: r.meeting_type_id,
      meeting_type_slug: meetingType?.slug ?? "",
      meeting_type_name: meetingType?.name ?? "Meeting",
      cadence: r.cadence,
      nth_occurrence: r.nth_occurrence,
      day_of_week: r.day_of_week,
      anchor_nth_occurrence: r.anchor_nth_occurrence,
      anchor_day_of_week: r.anchor_day_of_week,
      offset_days: r.offset_days,
      time_of_day: r.time_of_day,
      duration_minutes: r.duration_minutes,
      active: r.active,
    };
  });
}

export interface GenerateResult {
  created: number;
  skippedExisting: number;
}

/**
 * For every active rule, computes matching dates from today through
 * `throughDateISO` (inclusive), creates any meeting rows that don't
 * already exist for that meeting type + date, and applies rotations to
 * each new meeting exactly as manual creation does. Safe to re-run --
 * existing dates are skipped, not duplicated.
 */
export async function generateScheduledMeetings(supabase: SupabaseClient, throughDateISO: string): Promise<GenerateResult | { error: string }> {
  // Mountain Time, not the server's own UTC clock (2026-10-20 bugfix) --
  // a plain UTC "today" could shift the start of this candidate-date
  // window by a day for several hours each evening, same root cause as
  // lib/data/meetings.ts's autoArchivePastMeetings.
  const today = new Date(`${getMountainTimeNow().dateIso}T00:00:00`);
  const through = new Date(`${throughDateISO}T00:00:00`);
  if (through < today) return { error: "The end date must be today or later." };

  const rules = (await readScheduleRules(supabase, { strict: true })).filter((rule) => rule.active);
  if (!rules.length) return { created: 0, skippedExisting: 0 };

  const { data: typeRows, error: typeError } = await supabase.from("meeting_types").select("id, slug");
  if (typeError) return { error: "Could not load meeting types." };
  const slugById = new Map(((typeRows ?? []) as { id: string; slug: string }[]).map((t) => [t.id, t.slug]));

  let created = 0;
  let skippedExisting = 0;

  for (const rule of rules) {
    const candidateDates = candidateDatesForCadence(today, through, rule.cadence, rule);
    if (candidateDates.length === 0) continue;

    const { data: existing, error: lookupError } = await supabase
      .from("meetings")
      .select("date")
      .eq("meeting_type_id", rule.meeting_type_id)
      .in("date", candidateDates);
    if (lookupError) return { error: "Could not check for existing meetings." };
    const existingDates = new Set(((existing ?? []) as { date: string }[]).map((m) => m.date));

    const toCreate = candidateDates.filter((d) => !existingDates.has(d));
    skippedExisting += candidateDates.length - toCreate.length;
    if (toCreate.length === 0) continue;

    const { data: inserted, error } = await supabase
      .from("meetings")
      .upsert(
        toCreate.map((date) => ({
          meeting_type_id: rule.meeting_type_id,
          date,
          stage: "planning",
          time_of_day: rule.time_of_day,
          duration_minutes: rule.duration_minutes,
        })),
        { onConflict: "meeting_type_id,date", ignoreDuplicates: true }
      )
      .select("id, date");

    if (error) return { error: error.message };

    const slug = slugById.get(rule.meeting_type_id) ?? "";
    skippedExisting += toCreate.length - (inserted?.length ?? 0);
    for (const row of (inserted ?? []).sort((a, b) => a.date.localeCompare(b.date))) {
      await initializePlannedMeeting(supabase, row.id, rule.meeting_type_id, slug);
      created += 1;
    }
  }

  return { created, skippedExisting };
}

/** How far out automatic generation always keeps meetings covered --
 *  recomputed fresh on every call (via getMountainTimeNow), so the
 *  horizon keeps sliding forward as today advances. Matches this app's
 *  existing "today + ~2 months" default convention (see
 *  /youth-teaching-planning's own through-date default). */
const AUTO_GENERATE_WEEKS_AHEAD = 8;

function autoGenerateThroughDate(): string {
  const { dateIso } = getMountainTimeNow();
  const d = new Date(`${dateIso}T00:00:00`);
  d.setDate(d.getDate() + AUTO_GENERATE_WEEKS_AHEAD * 7);
  return d.toISOString().slice(0, 10);
}

// Daily maintenance keeps the rolling schedule filled using the same generator as the manual action.
export async function maintainUpcomingMeetings(supabase: SupabaseClient): Promise<void> {
  const result = await generateScheduledMeetings(supabase, autoGenerateThroughDate());
  if ("error" in result) throw new Error(result.error);
}
