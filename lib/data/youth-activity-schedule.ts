import { createClient } from "@/lib/supabase/server";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { weeklyDates } from "@/lib/data/cadence";
import { ACTIVITY_CLASSES, combinedTypeForClass } from "@/lib/data/class-activities-shared";
import { WEEKLY_ACTIVITY_WEEK_NUMBERS, type YouthWeeklyGroup } from "@/lib/data/youth-weekly-activity-constants";

/**
 * Generates the three combined-week youth activities (Combined YM,
 * Combined YM/YW, Combined YW) from today through a chosen date, per
 * the "Adult leaders planning youth activities" workflow in
 * PROJECT_CONTEXT.md. Deliberately separate from
 * lib/data/meeting-schedule.ts's cadence engine -- that one is tightly
 * coupled to meetings/meeting_types; this rotates plain-text youth
 * groups (youth_activity_rotations/youth_activity_rotation_members)
 * onto youth_activities rows, on an nth-Wednesday-of-month cadence that
 * has nothing to do with meetings.
 *
 * **Which week-of-month is which type of activity is itself an
 * admin-editable table now, not a hardcoded pattern** (migration 121,
 * 2026-12-06 -- the user's own request: "a YM and YW weekly activity
 * type table... listing weeks 1-5 for ym and for yw... used to
 * determine which weeks of the month are which type of activity").
 * Before this, YM and YW shared one single hardcoded weekly pattern
 * (1st Wednesday = Combined YM, 2nd & 4th = Combined YW, 3rd =
 * Combined YM/YW, 5th = nothing). `youth_weekly_activity_types` makes
 * the two genuinely independent -- each gets its own real row per
 * week number 1-5, from its own vocabulary (YM: Quorum/Combined YM/
 * Combined YM-YW; YW: Class/Combined YW/Combined YM-YW) -- seeded to
 * reproduce exactly the old hardcoded pattern, correctable from there
 * on `/youth-activities/manage/rotations`. `resolveWeeklyTargets`
 * (below) derives which real activity/activities a given week
 * actually needs: either side flagging "Combined YM/YW" always wins
 * (one joint activity); otherwise each side's own "Combined `<X>`"
 * independently produces its own activity -- which means a week CAN
 * produce two separate combined activities at once (YM combined one
 * way, YW combined a different way, not jointly) if the two tables
 * are ever set to disagree like that, rather than silently dropping
 * one. A week where both sides say their own plain individual type
 * (Quorum/Class) produces nothing here at all, same as before --
 * `fillYouthActivityPlaceholders` (below) is what gives an otherwise-
 * uncovered class/quorum its own "TBD" placeholder.
 *
 * **Each rotation's own "who's up" is a literal, independently-editable
 * 12-month table, not a cyclic list** (migration 118, reworked
 * 2026-12-06 -- the user's own words, after an earlier same-day pass
 * built a cyclic "ordered list + one anchor month" design instead:
 * "I want to plan rotations month by month for a full year and then
 * have it continue each year on that rotation unless changed").
 * `youth_activity_rotation_months` holds exactly 12 real rows per
 * rotation (`month_of_year` 1-12, each its own `group_name` or null)
 * -- keyed purely by month-of-year, with no year component at all, so
 * the same plan automatically repeats every year with no extra code,
 * and any month can be set to any class independently (including an
 * irregular pattern -- the same class twice, or skipping one some
 * months but not others, which a cyclic list could never express).
 * "Unless changed" is just editing a row directly on
 * `/youth-activities/manage/rotations`.
 *
 * Resolution is a plain lookup by the candidate date's own month
 * number -- this only ever runs once, at the moment a brand-new
 * activity row is created. An already-existing row's own
 * `planning_group` is never re-touched, so a manual override made
 * directly on the activity's own Combined-group page
 * (`ActivitiesTable`'s editable Planning Group column, 2026-10-11)
 * always wins and is never overwritten later -- the rotation only
 * ever writes the FIRST value a new activity gets. A month with
 * nothing chosen yet (`group_name` still null) leaves the new
 * activity's own `planning_group` null too, rather than blocking
 * generation for every other month.
 */

export const ROTATION_KEYS = ["combined_ym", "combined_ym_yw", "combined_yw"] as const;
export type RotationKey = (typeof ROTATION_KEYS)[number];

export const ROTATION_LABELS: Record<RotationKey, string> = {
  combined_ym: "Combined YM",
  combined_ym_yw: "Combined YM/YW",
  combined_yw: "Combined YW",
};

export interface WeeklyActivityTypeRow {
  id: string;
  youth_group: YouthWeeklyGroup;
  week_number: number;
  activity_type: string;
}

/** The YM/YW Weekly Activity Type table (migration 121) -- always
 *  returns exactly weeks 1-5 for each group, in order, even if a row
 *  is somehow missing (it shouldn't be -- the migration seeds all
 *  ten) -- a `null` `activity_type` rather than a week silently
 *  absent from the page. */
export async function getWeeklyActivityTypes(): Promise<{ ym: WeeklyActivityTypeRow[]; yw: WeeklyActivityTypeRow[] }> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("youth_weekly_activity_types")
    .select("id, youth_group, week_number, activity_type")
    .order("week_number", { ascending: true });

  const rows = (data ?? []) as WeeklyActivityTypeRow[];
  const byGroup = (group: YouthWeeklyGroup) => {
    const existing = new Map(rows.filter((r) => r.youth_group === group).map((r) => [r.week_number, r]));
    return WEEKLY_ACTIVITY_WEEK_NUMBERS.map(
      (week) => existing.get(week) ?? { id: "", youth_group: group, week_number: week, activity_type: "" }
    );
  };
  return { ym: byGroup("YM"), yw: byGroup("YW") };
}

/** Which real activity/activities a given week-of-month (1-5) needs,
 *  derived from that week's own YM/YW types -- see this file's own
 *  top comment for the full reasoning. Either side flagging
 *  "combined_ym_yw" always wins outright (one joint activity,
 *  regardless of what the other side says); otherwise each side's
 *  own "combined_<x>" independently produces its own target, so a
 *  week can resolve to 0, 1, or 2 real activities. */
function resolveWeeklyTargets(ymType: string, ywType: string): { key: RotationKey; groupName: string }[] {
  if (ymType === "combined_ym_yw" || ywType === "combined_ym_yw") {
    return [{ key: "combined_ym_yw", groupName: "Combined YM/YW" }];
  }

  const targets: { key: RotationKey; groupName: string }[] = [];
  if (ymType === "combined_ym") targets.push({ key: "combined_ym", groupName: "Combined YM" });
  if (ywType === "combined_yw") targets.push({ key: "combined_yw", groupName: "Combined YW" });
  return targets;
}

interface RotationState {
  id: string;
  /** month-of-year (1-12) -> assigned group, or null if not yet chosen. */
  byMonth: Map<number, string | null>;
}

function toISODate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Every Wednesday between start and end (inclusive), tagged with which
 *  occurrence (1st..5th) of that weekday it is within its own month. */
function wednesdaysWithOccurrence(start: Date, end: Date): { date: string; nth: number }[] {
  const results: { date: string; nth: number }[] = [];
  const d = new Date(start);
  while (d.getDay() !== 3) d.setDate(d.getDate() + 1); // 3 = Wednesday

  const occurrenceInMonth = new Map<string, number>(); // "YYYY-M" -> count so far

  while (d <= end) {
    const monthKey = `${d.getFullYear()}-${d.getMonth()}`;
    const nth = (occurrenceInMonth.get(monthKey) ?? 0) + 1;
    occurrenceInMonth.set(monthKey, nth);
    results.push({ date: toISODate(d), nth });
    d.setDate(d.getDate() + 7);
  }
  return results;
}

export interface GenerateYouthActivitiesResult {
  created: number;
  skippedExisting: number;
}

export async function generateCombinedYouthActivities(
  throughDateISO: string
): Promise<GenerateYouthActivitiesResult | { error: string }> {
  const supabase = await createClient();

  // Mountain Time, not the server's own UTC clock (2026-10-20 bugfix) --
  // see lib/data/meeting-schedule.ts's generateMeetingsFromRules for why.
  const today = new Date(`${getMountainTimeNow().dateIso}T00:00:00`);
  const through = new Date(`${throughDateISO}T00:00:00`);
  if (through < today) return { error: "The end date must be in the future." };

  const { data: rotationRows, error: rotationError } = await supabase
    .from("youth_activity_rotations")
    .select("id, key, youth_activity_rotation_months(month_of_year, group_name)")
    .in("key", ROTATION_KEYS as unknown as string[]);

  if (rotationError) return { error: rotationError.message };

  const rotations = new Map<RotationKey, RotationState>();
  for (const row of (rotationRows ?? []) as unknown[]) {
    const r = row as {
      id: string;
      key: RotationKey;
      youth_activity_rotation_months: { month_of_year: number; group_name: string | null }[] | null;
    };
    const byMonth = new Map<number, string | null>();
    for (const m of r.youth_activity_rotation_months ?? []) byMonth.set(m.month_of_year, m.group_name);
    rotations.set(r.key, { id: r.id, byMonth });
  }

  // Not blocking -- a rotation with no months configured yet (or one
  // specific month left blank) just leaves that activity's own
  // planning_group null, same "leave blank rather than block"
  // treatment every other optional field in this app already gets.

  const { ym: ymWeeklyTypes, yw: ywWeeklyTypes } = await getWeeklyActivityTypes();
  const ymTypeByWeek = new Map(ymWeeklyTypes.map((r) => [r.week_number, r.activity_type]));
  const ywTypeByWeek = new Map(ywWeeklyTypes.map((r) => [r.week_number, r.activity_type]));

  const candidates = wednesdaysWithOccurrence(today, through);
  const candidateDates = candidates.map((c) => c.date);

  // Keyed by (date, group_name), not just date -- a single Wednesday
  // can now resolve to two independent activities (see
  // resolveWeeklyTargets' own comment), so "does something already
  // exist that day" alone is no longer precise enough to decide
  // whether THIS specific target still needs generating.
  const { data: existing } = await supabase
    .from("youth_activities")
    .select("activity_date, group_name")
    .in("activity_date", candidateDates);
  const existingKeys = new Set(
    ((existing ?? []) as { activity_date: string; group_name: string }[]).map((r) => `${r.activity_date}::${r.group_name}`)
  );

  let created = 0;
  let skippedExisting = 0;
  const toInsert: Record<string, unknown>[] = [];

  for (const { date, nth } of candidates) {
    const targets = resolveWeeklyTargets(ymTypeByWeek.get(nth) ?? "quorum", ywTypeByWeek.get(nth) ?? "class");

    for (const target of targets) {
      const key = `${date}::${target.groupName}`;
      if (existingKeys.has(key)) {
        skippedExisting += 1;
        continue;
      }

      const rotation = rotations.get(target.key);
      const monthOfYear = Number(date.slice(5, 7));
      const planningGroup = rotation?.byMonth.get(monthOfYear) ?? null;

      toInsert.push({
        activity_date: date,
        activity_time: "19:00",
        title: `${ROTATION_LABELS[target.key]} Activity (TBD)`,
        group_name: target.groupName,
        planning_group: planningGroup,
        status: "draft",
        confirmed: false,
      });

      existingKeys.add(key); // guards against this same target somehow resolving twice within one run
      created += 1;
    }
  }

  if (toInsert.length > 0) {
    const { error: insertError } = await supabase.from("youth_activities").insert(toInsert);
    if (insertError) return { error: insertError.message };
  }

  return { created, skippedExisting };
}

/** Same rolling-horizon constant as meeting-schedule.ts's own
 *  autoGenerateUpcomingMeetings -- kept as a separate copy rather than
 *  shared, since the two engines are already deliberately independent
 *  (see this file's own top comment) and an 8-week default happens to
 *  suit both, not because they're meant to move together. */
const AUTO_GENERATE_WEEKS_AHEAD = 8;

function autoGenerateThroughDate(): string {
  const { dateIso } = getMountainTimeNow();
  const d = new Date(`${dateIso}T00:00:00`);
  d.setDate(d.getDate() + AUTO_GENERATE_WEEKS_AHEAD * 7);
  return d.toISOString().slice(0, 10);
}

/**
 * Lazy sweep, same pattern (and the same request behind it) as
 * meeting-schedule.ts's `autoGenerateUpcomingMeetings` -- run on every
 * `getYouthActivities()` call (Youth Activities' browsing pages, the
 * Manage page, etc.) so the fixed Wednesday combined-week rotation
 * just keeps existing roughly 8 weeks out, with nobody needing to
 * visit the Manage page and click "Generate Combined Activities"
 * themselves. The user's own request, 2026-10-16: "What if I didn't
 * want to ever have to generate typical activity or meeting dates...
 * Wednesday evenings are youth activity nights."
 *
 * Reuses `generateCombinedYouthActivities` exactly as the manual
 * button does -- idempotent (skips any date that already has an
 * activity) and silently does nothing if the three rotations' own
 * membership lists aren't configured yet (the same "missing
 * rotations" error the manual button would show, just swallowed here
 * rather than surfaced, since there's no one to show it to on a
 * background sweep). The manual button on the Manage page still
 * exists too, for generating further ahead or re-running directly
 * after editing rotation membership.
 */
export async function autoGenerateCombinedYouthActivities(): Promise<void> {
  try {
    await generateCombinedYouthActivities(autoGenerateThroughDate());
  } catch {
    // Swallow -- see this function's own doc comment.
  }
}

/** Separate, longer rolling horizon than the Combined-activity
 *  auto-generation above -- the user's own confirmed choice (2026-11-04,
 *  via AskUserQuestion) when this was built, kept as its own constant
 *  since the two have no reason to move together. */
const PLACEHOLDER_FILL_MONTHS_AHEAD = 3;

function placeholderFillThroughDate(): string {
  const { dateIso } = getMountainTimeNow();
  const d = new Date(`${dateIso}T00:00:00`);
  d.setMonth(d.getMonth() + PLACEHOLDER_FILL_MONTHS_AHEAD);
  return toISODate(d);
}

/**
 * "I would like to have a placeholder activity for every youth group
 * each week. It will list the group and TBD. I don't want to overwrite
 * any existing activities with this, but would like to fill the rest
 * of the table with these placeholders out as far as is reasonable"
 * (the user's own request, 2026-11-04). Confirmed via `AskUserQuestion`:
 * runs automatically, the same lazy-sweep pattern as
 * `autoGenerateCombinedYouthActivities` right above, rolling ~3 months
 * ahead rather than a one-time manual fill.
 *
 * For every Wednesday through that rolling horizon, for every one of
 * the 6 real classes (`ACTIVITY_CLASSES`) -- never touches anything
 * that already exists: a class with its own individual row, or one
 * covered by a shared Combined row (its own single-gender Combined, or
 * Combined YM/YW), is left completely alone regardless of its own
 * status/cancelled/confirmed state. Only a class with genuinely
 * nothing covering it that week gets a brand-new individual row,
 * title `"TBD"` -- so the per-class grid, the calendar (which already
 * prefixes a row's own group name onto its title, so this reads
 * "`<class>`: TBD" there), and Upcoming Activities always have
 * *something* to show instead of a blank line. Same defaults
 * (`activity_time: "19:00"`, `status: "published"`, `confirmed: false`)
 * every other individual-row insert elsewhere in this app already
 * uses for a brand-new row.
 *
 * **Must run strictly after `autoGenerateCombinedYouthActivities` and
 * `sweepYouthActivityCancellations` have both already settled**, not
 * alongside them in the same `Promise.all` (see `getYouthActivities`,
 * `lib/data/youth-activities.ts`) -- this has to see whichever Combined
 * activity (or cancellation placeholder) either of those just created
 * for a given week *before* deciding that week's classes have nothing
 * covering them, or it could stamp a redundant "TBD" row for a class
 * that's actually covered by something generated in the very same
 * sweep. That would be a real regression, not just clutter --
 * `resolveForClass` always prefers a class's own individual row over a
 * shared one, so a stray "TBD" row would silently hide the real
 * Combined activity (or the real cancellation) from that one class's
 * own view.
 */
export async function fillYouthActivityPlaceholders(): Promise<void> {
  try {
    const supabase = await createClient();
    const today = new Date(`${getMountainTimeNow().dateIso}T00:00:00`);
    const through = new Date(`${placeholderFillThroughDate()}T00:00:00`);
    const wednesdays = weeklyDates(today, through, 3);
    if (wednesdays.length === 0) return;

    const candidateGroupNames = new Set<string>(["Combined YM/YW", ...ACTIVITY_CLASSES]);
    for (const className of ACTIVITY_CLASSES) candidateGroupNames.add(combinedTypeForClass(className));

    const { data } = await supabase
      .from("youth_activities")
      .select("activity_date, group_name")
      .in("activity_date", wednesdays)
      .in("group_name", Array.from(candidateGroupNames));

    const groupsByDate = new Map<string, Set<string>>();
    for (const row of (data ?? []) as { activity_date: string; group_name: string }[]) {
      const set = groupsByDate.get(row.activity_date) ?? new Set<string>();
      set.add(row.group_name);
      groupsByDate.set(row.activity_date, set);
    }

    const toInsert: Record<string, unknown>[] = [];
    for (const date of wednesdays) {
      const groupsPresent = groupsByDate.get(date);
      for (const className of ACTIVITY_CLASSES) {
        const covered =
          groupsPresent?.has(className) ||
          groupsPresent?.has("Combined YM/YW") ||
          groupsPresent?.has(combinedTypeForClass(className));
        if (covered) continue;

        toInsert.push({
          activity_date: date,
          activity_time: "19:00",
          title: "TBD",
          group_name: className,
          status: "published",
          confirmed: false,
        });
      }
    }

    if (toInsert.length > 0) {
      await supabase.from("youth_activities").insert(toInsert);
    }
  } catch {
    // Swallow -- see this function's own doc comment.
  }
}

export interface YouthActivityRotationMonth {
  month_of_year: number;
  group_name: string | null;
}

export interface YouthActivityRotation {
  id: string;
  key: RotationKey;
  label: string;
  /** Always exactly 12 entries, month_of_year 1-12 in order -- see
   *  this function's own doc comment for why a month with nothing
   *  chosen yet still gets a real row rather than being missing. */
  months: YouthActivityRotationMonth[];
}

/**
 * The three combined-week rotations' own month-by-month plan, read for
 * `/youth-activities/manage/rotations`. Originally built as an
 * ordered, drag-reorderable member list + one advancing pointer
 * (migration 032's own next_index), the user's own request,
 * 2026-12-05: "please create rotation tables for the three youth
 * combined activity types." Reworked the same week, migration 118,
 * once the user clarified what "rotation" actually meant to them:
 * "I want to plan rotations month by month for a full year and then
 * have it continue each year on that rotation unless changed." A
 * literal 12-row-per-rotation table, keyed by month_of_year (1-12)
 * with no year component at all, is what makes "continue each year"
 * automatic -- there's no month this doesn't already have an answer
 * for, so nothing needs re-generating or re-copying forward each
 * January.
 *
 * Always returns exactly the 3 known rotations, in `ROTATION_KEYS`
 * order, each with exactly 12 month rows in order (1-12) -- migration
 * 118 seeds all 36 (blank) on creation, so a month with nothing chosen
 * yet is a real row with `group_name: null`, not a missing one.
 */
export async function getYouthActivityRotations(): Promise<YouthActivityRotation[]> {
  const supabase = await createClient();

  const { data } = await supabase
    .from("youth_activity_rotations")
    .select("id, key, youth_activity_rotation_months(month_of_year, group_name)")
    .in("key", ROTATION_KEYS as unknown as string[]);

  const rows = (data ?? []) as {
    id: string;
    key: RotationKey;
    youth_activity_rotation_months: YouthActivityRotationMonth[] | null;
  }[];
  const byKey = new Map(rows.map((r) => [r.key, r]));

  return ROTATION_KEYS.map((key) => {
    const row = byKey.get(key);
    const byMonth = new Map((row?.youth_activity_rotation_months ?? []).map((m) => [m.month_of_year, m.group_name]));
    const months: YouthActivityRotationMonth[] = [];
    for (let m = 1; m <= 12; m++) months.push({ month_of_year: m, group_name: byMonth.get(m) ?? null });
    return { id: row?.id ?? "", key, label: ROTATION_LABELS[key], months };
  });
}
