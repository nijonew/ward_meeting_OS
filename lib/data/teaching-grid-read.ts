import type { SupabaseClient } from "@supabase/supabase-js";
import { weeklyDates, nthWeekdayDates } from "./cadence";
import { getMountainTimeNow } from "./timezone";

export const FIFTH_SUNDAY_TEACHER = "Bishopric Planned";
export const FIFTH_SUNDAY_TOPIC = "5th Sunday";

export interface TeachingGridRow {
  classDate: string;
  recorded?: boolean;
  teacher: string;
  topic: string;
  /** Second-hour class cancellations (2026-11-14) -- true only when a
   *  real row exists for this date/class with `cancelled = true`;
   *  always false for a synthesized blank or 5th-Sunday-default row
   *  (see getTeachingAssignmentGrid below). */
  cancelled: boolean;
  cancellationNote: string | null;
  /** Free-text note, 2026-11-28 -- unlike every other field on this
   *  row, visible on the read-only Lessons page too (see
   *  `TeachingGridReadOnly`'s own `showNotes` prop), not just the
   *  editable Planning grid. */
  notes: string | null;
}

export interface TeachingGrid {
  teachingClass: string;
  rows: TeachingGridRow[];
}

/**
 * One row per upcoming Sunday between today and throughDateISO for a
 * single class, whether or not a teaching_assignments row exists yet
 * for it -- same "always show every date, fill in what's real" approach
 * as the Assignment Rotations grid (getAssignmentGrid in
 * lib/data/rotations.ts), just keyed on the calendar's own Sundays
 * instead of scheduled meetings (every Sunday exists whether or not
 * anything else is planned for it).
 *
 * **Reworked 2026-11-05** from a multi-class grid (one column per
 * class) into a single-class, two-field grid (Teacher + Topic columns
 * for one class) -- every real caller already narrowed to exactly one
 * class, so this is a simplification, not a capability loss. A Sunday
 * that's the 5th occurrence of its month (via the same nthWeekdayDates
 * this app's cadence-rule engines already use) defaults its two fields
 * to FIFTH_SUNDAY_TEACHER/FIFTH_SUNDAY_TOPIC whenever no real row has
 * been saved for it yet.
 *
 * **Gained `cancelled`/`cancellationNote`, 2026-11-14** -- driven by
 * Meeting Cancellations' new "cancel second-hour classes" option (see
 * `sweepMeetingCancellations`, lib/data/meeting-cancellations.ts).
 * Whenever a real row exists for a date, its own `cancelled` value
 * wins outright -- including over the 5th-Sunday default, since a
 * cancelled 5th Sunday shouldn't still show "Bishopric Planned."
 */
export async function readTeachingGrids(
  supabase: SupabaseClient, through: string, classes: readonly string[],
): Promise<TeachingGrid[]> {
  const today = new Date(`${getMountainTimeNow().dateIso}T00:00:00`);
  const end = new Date(`${through}T00:00:00`);
  const sundays = weeklyDates(today, end, 0);
  if (!sundays.length || !classes.length) return classes.map((teachingClass) => ({ teachingClass, rows: [] }));

  const fifth = new Set(nthWeekdayDates(today, end, 0, 5));
  const { data, error } = await supabase.from("teaching_assignments")
    .select("class_name, class_date, teacher_name, topic, cancelled, cancellation_note, notes")
    .in("class_name", classes).gte("class_date", sundays[0]).lte("class_date", sundays[sundays.length - 1]);
  if (error) throw new Error("Could not load teaching schedules.");
  const byClassDate = new Map(data.map((row) => [`${row.class_name}::${row.class_date}`, row]));
  return classes.map((teachingClass) => ({
    teachingClass,
    rows: sundays.map((classDate) => {
      const saved = byClassDate.get(`${teachingClass}::${classDate}`);
      return {
        classDate,
        recorded: Boolean(saved),
        teacher: saved ? saved.teacher_name ?? "" : fifth.has(classDate) ? FIFTH_SUNDAY_TEACHER : "",
        topic: saved ? saved.topic ?? "" : fifth.has(classDate) ? FIFTH_SUNDAY_TOPIC : "",
        cancelled: saved?.cancelled ?? false,
        cancellationNote: saved?.cancellation_note ?? null,
        notes: saved?.notes ?? null,
      };
    }),
  }));
}
