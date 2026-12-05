/**
 * Shared "by-month" rotation math -- a pure function of the calendar,
 * never a stored/advancing pointer like `rotations`/`youth_activity_rotations`
 * once used (`next_index`, only ever advanced when a real meeting or
 * activity was actually generated). A fixed anchor month (the real
 * calendar month the ordered list's first item is assigned to) plus
 * plain modulo month-counting needs no cron/sweep to stay correct for
 * any month, past or future -- it's recomputed fresh every time.
 *
 * First built for the Building Assignment rotation (migration 117,
 * lib/data/building-assignment.ts), then generalized here once the
 * Combined Activity rotations (migration 118,
 * lib/data/youth-activity-schedule.ts) needed the identical math --
 * the user's own request: "can we make the rotations for combined
 * activities a by-month type of thing?"
 */

/** "YYYY-MM-DD" -> a single integer month index (year * 12 + month),
 *  so "how many whole months apart" is plain integer subtraction with
 *  no timezone/Date-object involved at all. */
export function monthIndex(dateIso: string): number {
  const year = Number(dateIso.slice(0, 4));
  const month = Number(dateIso.slice(5, 7));
  return year * 12 + (month - 1);
}

/** Which item in `items` (in order) is assigned for `targetDateIso`'s
 *  own month, given a known anchor month -- the real calendar month
 *  item 0 is assigned to. `offsetMonths` shifts the target forward
 *  (1 = "next month") without needing a second date computed by the
 *  caller. Cycles indefinitely in both directions; returns null for an
 *  empty list. */
export function resolveByMonth<T>(items: T[], anchorMonthIso: string, targetDateIso: string, offsetMonths = 0): T | null {
  if (items.length === 0) return null;
  const diff = monthIndex(targetDateIso) + offsetMonths - monthIndex(anchorMonthIso);
  const idx = ((diff % items.length) + items.length) % items.length;
  return items[idx];
}
