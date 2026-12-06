import { createClient } from "@/lib/supabase/server";
import { weeklyDates, nthWeekdayDates } from "@/lib/data/cadence";
import { getMountainTimeNow } from "@/lib/data/timezone";
import type { Feature } from "@/lib/supabase/session-user";
import { readAccessibleClasses, readTaughtClassesForUser } from "./teaching-permissions";

/**
 * The 6 real YM/YW classes -- excludes the "Combined ..." pseudo-values
 * in YOUTH_ACTIVITY_GROUPS, which describe attendee scope for a combined
 * activity, not an actual class with its own Sunday lesson. Derived
 * rather than duplicated so a future class rename (like the mid-2026 YW
 * rename) only has to happen in one place.
 */
export * from "./teaching-permissions";

export const FIFTH_SUNDAY_TEACHER = "Bishopric Planned";
export const FIFTH_SUNDAY_TOPIC = "5th Sunday";

export interface TeachingGridRow {
  classDate: string;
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
export async function getTeachingAssignmentGrid(throughDateISO: string, teachingClass: string): Promise<TeachingGrid> {
  // Mountain Time, not the server's own UTC clock (2026-10-20 bugfix) --
  // see lib/data/meetings.ts's autoArchivePastMeetings for why.
  const today = new Date(`${getMountainTimeNow().dateIso}T00:00:00`);
  const through = new Date(`${throughDateISO}T00:00:00`);
  const sundays = weeklyDates(today, through, 0);

  if (sundays.length === 0) {
    return { teachingClass, rows: [] };
  }

  const fifthSundays = new Set(nthWeekdayDates(today, through, 0, 5));

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teaching_assignments")
    .select("class_date, teacher_name, topic, cancelled, cancellation_note, notes")
    .in("class_date", sundays)
    .eq("class_name", teachingClass);

  const byDate = new Map<
    string,
    { teacher: string; topic: string; cancelled: boolean; cancellationNote: string | null; notes: string | null }
  >();
  if (error) {
    // Most likely cause: migration 042 (which creates this table) hasn't
    // been run yet in this environment. Fail soft with an empty grid
    // rather than letting a raw Postgrest error surface as a Next.js
    // server error -- every other read in this app follows the same
    // if (error) convention (see getUpcomingMeetings, getMeetingTypes).
    console.error("getTeachingAssignmentGrid: query failed:", error.message);
  } else {
    for (const row of (data ?? []) as {
      class_date: string;
      teacher_name: string | null;
      topic: string | null;
      cancelled: boolean;
      cancellation_note: string | null;
      notes: string | null;
    }[]) {
      byDate.set(row.class_date, {
        teacher: row.teacher_name ?? "",
        topic: row.topic ?? "",
        cancelled: row.cancelled,
        cancellationNote: row.cancellation_note,
        notes: row.notes,
      });
    }
  }

  return {
    teachingClass,
    rows: sundays.map((classDate) => {
      const saved = byDate.get(classDate);
      if (saved) return { classDate, ...saved };
      if (fifthSundays.has(classDate)) {
        return {
          classDate,
          teacher: FIFTH_SUNDAY_TEACHER,
          topic: FIFTH_SUNDAY_TOPIC,
          cancelled: false,
          cancellationNote: null,
          notes: null,
        };
      }
      return { classDate, teacher: "", topic: "", cancelled: false, cancellationNote: null, notes: null };
    }),
  };
}

/**
 * Which class(es) a signed-in account may view/edit on
 * /youth-teaching-planning -- resolves auth user -> people row (via
 * people.profile_id) -> youth_class_teachers rows -> class names. Mirrors
 * getVisibleMeetingTypesForUser's exact shape (lib/data/meeting-type-access.ts),
 * including its same optional `personId` short-circuit (2026-11-14
 * performance pass) -- pass `profile.personId` from an already-resolved
 * getSessionUser() to skip the `people` lookup below entirely.
 * Returns an empty list for an account with no matched `people` row, or
 * one with no assignments yet -- callers should treat that as "no
 * classes," not an error.
 */
export async function getTaughtClassesForUser(userId: string, personId?: string | null) {
  return readTaughtClassesForUser(await createClient(), userId, personId);
}

export async function getAccessibleClasses(userId: string, features?: Set<Feature>, personId?: string | null) {
  return readAccessibleClasses(await createClient(), userId, features, personId);
}
