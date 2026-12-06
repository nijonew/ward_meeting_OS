/**
 * Pure date-computation helpers shared by every cadence-rule feature
 * (Meeting Schedule, Youth Activity Schedule, Ward Event Schedule), plus
 * `monthlyDateDates` below (added 2026-11-04 for the Announcement
 * recurrence expansion in lib/data/announcements.ts -- a different
 * cadence vocabulary than the three shapes above, but the same kind of
 * pure date math, so it lives here rather than a second copy elsewhere).
 * Extracted from lib/data/meeting-schedule.ts so the three cadence
 * shapes (weekly / nth_weekday / relative) stay defined in exactly one
 * place -- a second, drifted copy of this date math would be a real bug
 * risk given how fiddly month-boundary handling is.
 */

export type CadenceShape = "weekly" | "nth_weekday" | "relative";

/** Promoted out of lib/data/announcement-constants.ts (2026-12-06, for
 *  Reminders' own weekday/nth-occurrence pickers) -- pure, generic
 *  weekday vocabulary with no reason to live in a file named for one
 *  specific feature. That file re-exports all three so its own
 *  existing imports (RecurrenceFields.tsx, etc.) need no change. */
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const WEEKDAY_PLURAL_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"] as const;
export const NTH_OCCURRENCE_NAMES = ["1st", "2nd", "3rd", "4th", "5th"] as const;

export function toISODate(d: Date): string {
  const year = String(d.getFullYear()).padStart(4, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** "1st"/"2nd"/"3rd"/"4th"/"11th"-"13th" -- promoted out of
 *  lib/data/announcements.ts (2026-12-06, for Reminders' own
 *  "the 15th"/"the 2nd Tuesday" phrasing) so the one implementation
 *  can't drift between the two callers. */
export function ordinal(day: number): string {
  if (day % 100 >= 11 && day % 100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

/** Every date between start and end, inclusive -- a 'daily' rule, added
 *  2026-11-28 for the Announcement recurrence feature (the simplest of
 *  its four cadence shapes, no day-of-week/day-of-month field needed). */
export function dailyDates(start: Date, end: Date): string[] {
  const dates: string[] = [];
  const d = new Date(start);
  while (d <= end) {
    dates.push(toISODate(d));
    d.setDate(d.getDate() + 1);
  }
  return dates;
}

/** All dates matching day_of_week between start and end (inclusive), for a 'weekly' rule. */
export function weeklyDates(start: Date, end: Date, dayOfWeek: number): string[] {
  const dates: string[] = [];
  const d = new Date(start);
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6 || !Number.isFinite(d.getTime())) return dates;
  d.setDate(d.getDate() + (dayOfWeek - d.getDay() + 7) % 7);
  while (d <= end) {
    dates.push(toISODate(d));
    d.setDate(d.getDate() + 7);
  }
  return dates;
}

/** The Nth occurrence of dayOfWeek in the given month, or null if that month doesn't have one (e.g. no 5th). */
export function nthOccurrenceInMonth(year: number, month: number, dayOfWeek: number, nth: number): Date | null {
  const matches: Date[] = [];
  for (let day = 1; day <= 31; day++) {
    const candidate = new Date(year, month, day);
    if (candidate.getMonth() !== month) break; // ran past end of month
    if (candidate.getDay() === dayOfWeek) matches.push(candidate);
  }
  return matches[nth - 1] ?? null;
}

/** The Nth occurrence of day_of_week in each month between start and end (inclusive). */
export function nthWeekdayDates(start: Date, end: Date, dayOfWeek: number, nth: number): string[] {
  const dates: string[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const last = new Date(end.getFullYear(), end.getMonth(), 1);

  while (cursor <= last) {
    const picked = nthOccurrenceInMonth(cursor.getFullYear(), cursor.getMonth(), dayOfWeek, nth);
    if (picked && picked >= start && picked <= end) {
      dates.push(toISODate(picked));
    }
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return dates;
}

/** Every occurrence of a fixed day-of-month (e.g. "the 15th") between
 *  start and end, inclusive -- skips any month that doesn't have that
 *  day at all (e.g. the 31st in a 30-day month) rather than letting
 *  `Date`'s own rollover silently land it on the 1st-2nd of the next
 *  month instead. */
export function monthlyDateDates(start: Date, end: Date, dayOfMonth: number): string[] {
  const dates: string[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const last = new Date(end.getFullYear(), end.getMonth(), 1);

  while (cursor <= last) {
    const candidate = new Date(cursor.getFullYear(), cursor.getMonth(), dayOfMonth);
    if (candidate.getMonth() === cursor.getMonth() && candidate >= start && candidate <= end) {
      dates.push(toISODate(candidate));
    }
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return dates;
}

/** Every occurrence of one or more weekdays, every Nth week -- Reminders'
 *  own `weekly` recurrence (2026-12-06), which needs strictly more than
 *  `weeklyDates` above (one fixed weekday, every single week): "certain
 *  days of the week" (a set, not one day) and "every xth week" (an
 *  interval), both on the same shape. Week 0 anchors at the Sunday
 *  on/before `anchor` (defaulting to `start`, which is what every other
 *  cadence helper in this file already assumes) -- a candidate day only
 *  counts if its own weekday is in `daysOfWeek` AND the number of full
 *  weeks since that anchor is a multiple of `intervalWeeks`, so every
 *  selected weekday within the same calendar week moves together, not
 *  independently.
 *
 *  **`anchor` matters whenever `start` isn't the reminder's own real
 *  pattern start** -- e.g. resolving "the next occurrence from today
 *  forward" for a reminder whose own interval began months ago: scanning
 *  only `[today, horizon]` but anchoring week 0 at `today` would make the
 *  cycle silently drift to a different phase every time "today" moves
 *  forward. Always pass the reminder's own real `start_date` as `anchor`
 *  in that case (see lib/data/reminders.ts's `nextReminderOccurrence`).
 *
 *  A plain day-by-day walk, not week-stepping -- this only ever runs
 *  over a bounded ~2-year window (see `nextReminderOccurrence`), so the
 *  simpler loop costs nothing real. */
export function weeklyIntervalDates(start: Date, end: Date, daysOfWeek: number[], intervalWeeks: number, anchor: Date = start): string[] {
  const dates: string[] = [];
  const daySet = new Set(daysOfWeek);
  const interval = Math.max(1, intervalWeeks);
  if (daySet.size === 0) return dates;

  const anchorSunday = new Date(anchor);
  anchorSunday.setDate(anchorSunday.getDate() - anchorSunday.getDay());

  const d = new Date(start);
  while (d <= end) {
    if (daySet.has(d.getDay())) {
      const daysSinceAnchor = Math.round((d.getTime() - anchorSunday.getTime()) / (1000 * 60 * 60 * 24));
      const weekIndex = Math.floor(daysSinceAnchor / 7);
      // Normalized (not a plain `%`) so a day scanned before the anchor
      // -- which can't happen for Reminders today, but isn't ruled out
      // by this function's own general signature -- still resolves a
      // non-negative phase instead of JS's sign-preserving remainder.
      if (((weekIndex % interval) + interval) % interval === 0) dates.push(toISODate(d));
    }
    d.setDate(d.getDate() + 1);
  }
  return dates;
}

/** One occurrence per year on a fixed month + day-of-month, between start
 *  and end inclusive -- Reminders' own `annual` recurrence (2026-12-06,
 *  "nth month of the year"). Same rollover-safety check as
 *  `monthlyDateDates` above (e.g. Feb 29 in a non-leap year simply
 *  doesn't occur that year, rather than silently landing on March 1st). */
export function annualDates(start: Date, end: Date, month: number, dayOfMonth: number): string[] {
  const dates: string[] = [];
  for (let year = start.getFullYear(); year <= end.getFullYear(); year++) {
    const candidate = new Date(year, month - 1, dayOfMonth);
    if (candidate.getMonth() === month - 1 && candidate >= start && candidate <= end) {
      dates.push(toISODate(candidate));
    }
  }
  return dates;
}

/**
 * Dates computed as "offsetDays days after (or before, if negative) the
 * Nth occurrence of anchorDayOfWeek" in each month -- e.g. "2 days after
 * the 3rd Sunday" (the Tuesday that follows it, whichever numbered
 * Tuesday that happens to be that month). Shift the range back by the
 * offset to find the exact months that can supply an anchor.
 */
export function relativeDates(
  start: Date,
  end: Date,
  anchorDayOfWeek: number,
  anchorNth: number,
  offsetDays: number
): string[] {
  const dates: string[] = [];
  const firstAnchor = new Date(start);
  firstAnchor.setDate(firstAnchor.getDate() - offsetDays);
  const lastAnchor = new Date(end);
  lastAnchor.setDate(lastAnchor.getDate() - offsetDays);
  const cursor = new Date(firstAnchor.getFullYear(), firstAnchor.getMonth(), 1);
  const last = new Date(lastAnchor.getFullYear(), lastAnchor.getMonth(), 1);

  while (cursor <= last) {
    const anchor = nthOccurrenceInMonth(cursor.getFullYear(), cursor.getMonth(), anchorDayOfWeek, anchorNth);
    if (anchor) {
      const candidate = new Date(anchor);
      candidate.setDate(candidate.getDate() + offsetDays);
      if (candidate >= start && candidate <= end) {
        dates.push(toISODate(candidate));
      }
    }
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return dates;
}

/** Computes candidate dates for any of the three cadence shapes, given the shape-specific fields. */
export function candidateDatesForCadence(
  start: Date,
  end: Date,
  cadence: CadenceShape,
  fields: {
    day_of_week: number | null;
    nth_occurrence: number | null;
    anchor_day_of_week: number | null;
    anchor_nth_occurrence: number | null;
    offset_days: number | null;
  }
): string[] {
  if (cadence === "weekly") {
    return weeklyDates(start, end, fields.day_of_week ?? 0);
  }
  if (cadence === "nth_weekday") {
    return nthWeekdayDates(start, end, fields.day_of_week ?? 0, fields.nth_occurrence ?? 1);
  }
  return relativeDates(
    start,
    end,
    fields.anchor_day_of_week ?? 0,
    fields.anchor_nth_occurrence ?? 1,
    fields.offset_days ?? 0
  );
}

/** Reads and validates the cadence-dependent fields shared by every cadence-rule form. */
export function readCadenceFields(formData: FormData):
  | {
      cadence: CadenceShape;
      day_of_week: number | null;
      nth_occurrence: number | null;
      anchor_day_of_week: number | null;
      anchor_nth_occurrence: number | null;
      offset_days: number | null;
    }
  | { error: string } {
  const cadence = String(formData.get("cadence") ?? "");

  let day_of_week: number | null = null;
  let nth_occurrence: number | null = null;
  let anchor_day_of_week: number | null = null;
  let anchor_nth_occurrence: number | null = null;
  let offset_days: number | null = null;

  function readInteger(name: string, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
    const value = formData.get(name);
    if (typeof value !== "string" || value.trim() === "") return null;
    const number = Number(value);
    return Number.isSafeInteger(number) && number >= min && number <= max ? number : null;
  }

  if (cadence === "weekly" || cadence === "nth_weekday") {
    day_of_week = readInteger("day_of_week", 0, 6);
    if (day_of_week === null) return { error: "Choose a day of the week." };
    if (cadence === "nth_weekday") {
      nth_occurrence = readInteger("nth_occurrence", 1, 5);
      if (nth_occurrence === null) return { error: "Choose 1st through 5th." };
    }
  } else if (cadence === "relative") {
    anchor_day_of_week = readInteger("anchor_day_of_week", 0, 6);
    anchor_nth_occurrence = readInteger("anchor_nth_occurrence", 1, 5);
    offset_days = readInteger("offset_days", -2147483648, 2147483647);
    if (anchor_day_of_week === null) return { error: "Choose the anchor day of the week." };
    if (anchor_nth_occurrence === null) return { error: "Choose the anchor's 1st through 5th." };
    if (offset_days === null) return { error: "Enter a whole-number day offset." };
  } else {
    return { error: "Unknown cadence." };
  }

  return { cadence, day_of_week, nth_occurrence, anchor_day_of_week, anchor_nth_occurrence, offset_days };
}
