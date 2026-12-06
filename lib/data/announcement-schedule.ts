import { WEEKDAY_NAMES, WEEKDAY_PLURAL_NAMES, NTH_OCCURRENCE_NAMES } from "@/lib/data/announcement-constants";
import { dailyDates, weeklyDates, nthWeekdayDates, monthlyDateDates, ordinal } from "@/lib/data/cadence";

/**
 * "Monday, October 19th" -- not the abbreviated "Mon, Oct 19" this app
 * used before 2026-10-18 (the user's own request, naming the exact
 * format wanted: "day of the week, month, date (monday, october 19th
 * at 6:00 pm)"). Shared between the public Announcements page and the
 * Conducting script's own spoken wording -- both read an announcement
 * out to someone (silently or aloud), so both wanted the same
 * reader-friendly format, not the admin grid's plain `<input
 * type="date">` editing fields, which are untouched.
 */
export function formatAnnouncementDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  const weekday = d.toLocaleDateString("en-US", { weekday: "long" });
  const month = d.toLocaleDateString("en-US", { month: "long" });
  return `${weekday}, ${month} ${ordinal(d.getDate())}`;
}

/** Postgres `time` columns come back as 24-hour "HH:MM:SS" strings --
 *  rendered as plain AM/PM, same conversion this app already applied
 *  to the public Announcements page in 2026-10-10, now shared with
 *  the Conducting script too. */
export function formatAnnouncementTime(t: string): string {
  const [hStr, mStr] = t.split(":");
  const h = parseInt(hStr, 10);
  if (Number.isNaN(h)) return t;
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${mStr} ${period}`;
}

/** "Monday, October 19th at 6:00 PM" -- or a full range when the end
 *  date/time differs from the start. Used by the public Announcements
 *  listing; the Conducting script's own wording only ever reads the
 *  start date/time aloud (unchanged scope, just the new format) via
 *  `formatAnnouncementDate`/`formatAnnouncementTime` directly. */
export function formatAnnouncementDateRange(a: {
  start_date: string | null;
  start_time: string | null;
  end_date: string | null;
  end_time: string | null;
}): string | null {
  if (!a.start_date) return null;
  let text = formatAnnouncementDate(a.start_date);
  if (a.start_time) text += ` at ${formatAnnouncementTime(a.start_time)}`;
  if (a.end_date && a.end_date !== a.start_date) {
    text += ` – ${formatAnnouncementDate(a.end_date)}`;
    if (a.end_time) text += ` at ${formatAnnouncementTime(a.end_time)}`;
  } else if (a.end_time) {
    text += ` – ${formatAnnouncementTime(a.end_time)}`;
  }
  return text;
}

/**
 * "Monday, October 19th at 6:00 PM - Stake Center" -- the date/time
 * range, then the location, 2026-10-18 (the user's own follow-up:
 * "move the location in an announcement to be after the time and
 * date"). Both the public Announcements page and the Conducting
 * script used to show/say the two independently (a separate
 * "Location: X" line or sentence, not necessarily positioned near the
 * date at all) -- this combines them into the one line the user asked
 * for, applied to both since they asked the date-format change itself
 * be kept in sync across "the conducting view and where they are
 * viewed." Falls back to whichever single piece is actually present
 * when the other is missing (an undated announcement can still have a
 * location; a located one might have no date), rather than dropping
 * either silently.
 */
export function formatAnnouncementSchedule(a: {
  start_date: string | null;
  start_time: string | null;
  end_date: string | null;
  end_time: string | null;
  location: string | null;
}): string | null {
  const dateRange = formatAnnouncementDateRange(a);
  if (dateRange && a.location) return `${dateRange} - ${a.location}`;
  return dateRange || a.location || null;
}

/** "September 6" -- no weekday, no year. Used only for a recurring
 *  series' own date range, where the cadence phrase already states
 *  which weekday the series falls on (repeating it in the date too is
 *  exactly the confusing shape the user flagged: "Sunday, September
 *  6th... Sunday, November 22nd" reads like it spans every day in
 *  between, not "weekly on Sundays"). `formatAnnouncementDate` (above)
 *  is still used as-is for a one-time item, where stating the weekday
 *  is the whole point. */
function formatMonthDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  const month = d.toLocaleDateString("en-US", { month: "long" });
  return `${month} ${ordinal(d.getDate())}`;
}

export interface RecurrenceFields {
  recurrence: string | null;
  recurrence_day_of_week: number | null;
  recurrence_nth_occurrence: number | null;
  recurrence_day_of_month: number | null;
}

/**
 * Every real calendar date a recurring announcement actually falls on,
 * within `[rangeStartIso, rangeEndIso]` (inclusive) AND within the
 * series' own active window (`start_date` through `end_date`, or
 * unbounded going forward when `end_date` is null -- migration 083's
 * own "ongoing" meaning, see `sweepPastAnnouncements`'s own comment on
 * this same meaning). Returns `[]` for a non-recurring item (callers
 * should use its plain `start_date` instead) or one with no
 * `start_date` at all (nothing to anchor a cadence to).
 *
 * Built 2026-11-04 for the Ward Calendar View specifically (the user's
 * own report: "events that recur are not showing up for each
 * occurrence in the calendar") -- the public Announcements LIST page
 * deliberately still shows a recurring item as one row with its own
 * cadence phrase ("Weekly on Sundays, starting September 6"), which
 * this doesn't change; a literal list of every date would be the wrong
 * shape there. The calendar is different -- it's a grid of individual
 * days, so a recurring item genuinely needs a dot on every day it
 * actually happens, not just its own series-start date.
 *
 * Bounded to the given range on purpose, not "every occurrence ever" --
 * an ongoing series has no real upper bound at all, so expanding its
 * full history/future would be unbounded. Callers pass the calendar's
 * own currently-displayed month grid (plus its leading/trailing days
 * from adjacent months) as the range; the three cadence shapes reuse
 * the exact same date math `/meeting-schedule`'s own cadence engine
 * already relies on (`lib/data/cadence.ts`), not a second, drifted
 * copy of month-boundary handling.
 */
export function announcementOccurrenceDates(
  a: RecurrenceFields & { start_date: string | null; end_date: string | null },
  rangeStartIso: string,
  rangeEndIso: string
): string[] {
  if (!a.recurrence || !a.start_date) return [];

  const seriesStart = new Date(`${a.start_date}T00:00:00`);
  const seriesEnd = a.end_date ? new Date(`${a.end_date}T00:00:00`) : null;
  const rangeStart = new Date(`${rangeStartIso}T00:00:00`);
  const rangeEnd = new Date(`${rangeEndIso}T00:00:00`);

  const effectiveStart = seriesStart > rangeStart ? seriesStart : rangeStart;
  const effectiveEnd = seriesEnd && seriesEnd < rangeEnd ? seriesEnd : rangeEnd;
  if (effectiveStart > effectiveEnd) return [];

  if (a.recurrence === "daily") {
    return dailyDates(effectiveStart, effectiveEnd);
  }
  if (a.recurrence === "weekly") {
    return weeklyDates(effectiveStart, effectiveEnd, a.recurrence_day_of_week ?? 0);
  }
  if (a.recurrence === "monthly_nth_weekday") {
    return nthWeekdayDates(effectiveStart, effectiveEnd, a.recurrence_day_of_week ?? 0, a.recurrence_nth_occurrence ?? 1);
  }
  if (a.recurrence === "monthly_date") {
    return monthlyDateDates(effectiveStart, effectiveEnd, a.recurrence_day_of_month ?? 1);
  }
  return [];
}

/**
 * "Weekly on Sundays" / "Monthly on the 2nd Tuesday" / "Monthly on the
 * 15th" -- migration 083's recurrence fields, read into one phrase.
 * Returns null for a one-time item (`recurrence` unset) -- callers
 * fall back to the plain weekday-stating date format in that case.
 */
export function formatAnnouncementRecurrencePhrase(a: RecurrenceFields): string | null {
  if (a.recurrence === "daily") {
    return "Daily";
  }
  if (a.recurrence === "weekly") {
    return `Weekly on ${WEEKDAY_PLURAL_NAMES[a.recurrence_day_of_week ?? 0]}`;
  }
  if (a.recurrence === "monthly_nth_weekday") {
    const nth = NTH_OCCURRENCE_NAMES[(a.recurrence_nth_occurrence ?? 1) - 1] ?? "1st";
    return `Monthly on the ${nth} ${WEEKDAY_NAMES[a.recurrence_day_of_week ?? 0]}`;
  }
  if (a.recurrence === "monthly_date") {
    return `Monthly on the ${ordinal(a.recurrence_day_of_month ?? 1)}`;
  }
  return null;
}

/**
 * The full schedule line for any announcement, one-time or recurring
 * -- `formatAnnouncementSchedule` (above) for a one-time item,
 * unchanged; for a recurring one, the cadence phrase plus the
 * occurrence's own time and the series' own date range (weekday-free,
 * see `formatMonthDay`), then location, same ordering/joining as the
 * one-time version. Public page + Conducting script both use this now
 * instead of calling `formatAnnouncementSchedule` directly, so a
 * recurring item reads correctly in both places.
 */
export function formatAnnouncementScheduleLine(
  a: RecurrenceFields & {
    start_date: string | null;
    start_time: string | null;
    end_date: string | null;
    end_time: string | null;
    location: string | null;
  }
): string | null {
  const phrase = formatAnnouncementRecurrencePhrase(a);
  if (!phrase) return formatAnnouncementSchedule(a);

  const parts = [phrase];
  if (a.start_time && a.end_time) parts.push(`${formatAnnouncementTime(a.start_time)} – ${formatAnnouncementTime(a.end_time)}`);
  else if (a.start_time) parts.push(formatAnnouncementTime(a.start_time));

  if (a.start_date) {
    parts.push(a.end_date && a.end_date !== a.start_date ? `${formatMonthDay(a.start_date)} – ${formatMonthDay(a.end_date)}` : `starting ${formatMonthDay(a.start_date)}`);
  }

  let text = parts.join(", ");
  if (a.location) text += ` - ${a.location}`;
  return text;
}

/**
 * Soonest-date-to-latest, dateless last -- the one shared comparator
 * behind every announcement ordering in this app: the public page's
 * own `groupAndSortAnnouncements` (below) and, as of 2026-10-25, the
 * order announcements appear *in a meeting* too (Sacrament Meeting's
 * own Announcements block, `getAnnouncementsByPlannedElement` in
 * lib/data/sacrament-announcements.ts; Bishopric Meeting/Ward
 * Council/Youth Council's Review section,
 * `getAnnouncementsForMeetingReview` in lib/data/meeting-review.ts) --
 * the user's own request: "I would like for the sort we discussed for
 * announcements to also apply to the order in which they appear in
 * meetings." Both of those previously sorted a different way (title
 * alphabetically, or newest-submitted-first) with no relationship to
 * when the announcement is actually happening.
 */
export function compareAnnouncementsBySchedule<T extends { start_date: string | null; start_time: string | null }>(
  a: T,
  b: T
): number {
  if (!a.start_date && !b.start_date) return 0;
  if (!a.start_date) return 1;
  if (!b.start_date) return -1;
  if (a.start_date !== b.start_date) return a.start_date.localeCompare(b.start_date);
  return (a.start_time ?? "").localeCompare(b.start_time ?? "");
}

export interface AnnouncementGroup<T> {
  /** The shared title every item in this group has in common -- taken
   *  from whichever member sorts first within the group (its own
   *  earliest-dated one, if any has a date). */
  title: string;
  items: T[];
}

/**
 * Groups announcements sharing an exact title (trimmed, case-
 * insensitive) together, then sorts everything soonest-date-to-latest
 * -- both the groups themselves (by their own earliest dated member)
 * and each group's own members -- for the public page's listing
 * (2026-10-24, the user's own request, after noticing several
 * same-titled entries for different dates scattered apart by the old
 * submission-time sort: "I have several assignments on different
 * dates. They have the same title and I want them grouped together,
 * but I want the overall sort to be by soonest date to latest date,
 * but with those of the same title grouped together").
 *
 * An announcement with no `start_date` at all (General Information, a
 * standing Lesson note, etc. -- legitimately has nothing to sort by)
 * sorts to the very end, as its own group if its title is otherwise
 * unique, ordered alphabetically by title among the other dateless
 * ones -- consistent with every other date-based sort already in this
 * app treating "no date" as "last," never "first." Grouping is purely
 * a display concern -- it doesn't change what's fetched or which rows
 * are considered published; `getPublishedAnnouncements` (or any other
 * already-filtered list) is meant to be passed straight through.
 */
export function groupAndSortAnnouncements<T extends { title: string; start_date: string | null; start_time: string | null }>(
  announcements: T[]
): AnnouncementGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const a of announcements) {
    const key = a.title.trim().toLowerCase();
    const existing = groups.get(key);
    if (existing) existing.push(a);
    else groups.set(key, [a]);
  }

  const result: AnnouncementGroup<T>[] = Array.from(groups.values()).map((items) => {
    // Dated items first (soonest first), dateless items last -- so
    // `sorted[0].start_date` below is the group's own earliest date,
    // or null only when nothing in the group has one at all.
    const sorted = [...items].sort(compareAnnouncementsBySchedule);
    return { title: sorted[0].title, items: sorted };
  });

  result.sort((a, b) => {
    const dateA = a.items[0].start_date;
    const dateB = b.items[0].start_date;
    if (!dateA && !dateB) return a.title.localeCompare(b.title);
    if (!dateA) return 1;
    if (!dateB) return -1;
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    return a.title.localeCompare(b.title);
  });

  return result;
}
