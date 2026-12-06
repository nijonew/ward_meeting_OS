import {
  dailyDates,
  nthWeekdayDates,
  monthlyDateDates,
  annualDates,
  ordinal,
  toISODate,
  WEEKDAY_NAMES,
  WEEKDAY_PLURAL_NAMES,
  NTH_OCCURRENCE_NAMES,
} from "@/lib/data/cadence";
import { isAnnualReminderDate, MONTH_NAMES, type ReminderRecurrenceType, type LeadTimeUnit } from "@/lib/data/reminder-constants";

/**
 * Personal + Calling reminders (migration 120, 2026-12-06) -- the
 * user's own request: "Let's also add reminder element(s) to be
 * available on the landing page. Personal reminders and calling
 * reminders... recurring with the ability to select daily, certain
 * days of the week, nth '[day of week]' in the month, nth month of
 * the year, every xth week... schedule reminders to happen x days or
 * x weeks or x months before the due date."
 *
 * Every occurrence/status computation below is a pure function of the
 * stored fields and the calendar -- nothing is ever stored or
 * advanced (no next_index-style pointer), same philosophy as the
 * Building Assignment/Combined Activity rotations built the day
 * before. No push notifications or emails anywhere in this app yet --
 * this is a plain computed read for display, same as every other
 * "due"/"recent" list already here (e.g. Speaker & Prayer History's
 * own Due lists).
 */

export type ReminderScope = "personal" | "calling";
export type ReminderStatus = "active" | "archived";

export interface Reminder {
  id: string;
  title: string;
  body: string | null;
  scope: ReminderScope;
  person_id: string | null;
  calling_id: string | null;
  created_by_person_id: string | null;
  is_recurring: boolean;
  due_date: string | null;
  start_date: string;
  expiration_date: string | null;
  recurrence_type: ReminderRecurrenceType | null;
  recurrence_interval_weeks: number | null;
  recurrence_days_of_week: string | null;
  recurrence_nth_occurrence: number | null;
  recurrence_day_of_week: number | null;
  recurrence_day_of_month: number | null;
  recurrence_month: number | null;
  lead_time_value: number | null;
  lead_time_unit: LeadTimeUnit | null;
  status: ReminderStatus;
}

export interface ReminderWithCalling extends Reminder {
  calling_name: string | null;
  revision: string;
}

export type ReminderDisplayStatus = "overdue" | "due_soon" | "upcoming" | "expired" | "archived";

const OCCURRENCE_HORIZON_YEARS = 2;
const DAY_MS = 86_400_000;

function readWeeklyDays(value: string | null): number[] {
  return (value ?? "").split(",").map((day) => day.trim()).filter((day) => /^[0-6]$/.test(day)).map(Number);
}

function nextWeeklyReminder(r: Reminder, windowStartIso: string): string | null {
  const start = Date.parse(windowStartIso);
  const anchor = new Date(r.start_date);
  const anchorSunday = anchor.getTime() - anchor.getUTCDay() * DAY_MS;
  const weekMs = 7 * DAY_MS;
  const interval = r.recurrence_interval_weeks ?? 1;
  if (!Number.isInteger(interval) || interval < 1) return null;

  // Jump to the first eligible week without scanning an interval that may span years.
  const currentWeek = Math.floor((start - anchorSunday) / weekMs);
  const activeSunday = anchorSunday + Math.ceil(currentWeek / interval) * interval * weekMs;
  let next = Infinity;
  for (const day of readWeeklyDays(r.recurrence_days_of_week)) {
    const candidate = activeSunday + day * DAY_MS;
    next = Math.min(next, candidate < start ? candidate + interval * weekMs : candidate);
  }

  const date = new Date(next);
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() > 9999) return null;
  const occurrence = date.toISOString().slice(0, 10);
  return r.expiration_date && occurrence > r.expiration_date ? null : occurrence;
}

function subtractLeadTime(dueIso: string, value: number, unit: LeadTimeUnit): number {
  const due = Date.parse(dueIso);
  if (unit === "days") return due - value * DAY_MS;
  if (unit === "weeks") return due - value * 7 * DAY_MS;

  const date = new Date(due);
  const dueDay = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() - value, 1);
  if (!Number.isFinite(date.getTime())) return -Infinity;

  const endOfMonth = new Date(date);
  endOfMonth.setUTCMonth(date.getUTCMonth() + 1, 0);
  return date.setUTCDate(Math.min(dueDay, endOfMonth.getUTCDate()));
}

/** The next real occurrence on/after `todayIso`, bounded by the
 *  reminder's own start_date/expiration_date -- null if there isn't
 *  one (a one-time reminder already past its due date, or a recurring
 *  one with no remaining occurrence before it expires). */
export function nextReminderOccurrence(r: Reminder, todayIso: string): string | null {
  if (!r.is_recurring) {
    if (!r.due_date) return null;
    return r.due_date >= todayIso ? r.due_date : null;
  }

  const windowStartIso = todayIso > r.start_date ? todayIso : r.start_date;
  if (r.recurrence_type === "weekly") return nextWeeklyReminder(r, windowStartIso);
  const horizon = new Date(`${windowStartIso}T00:00:00`);
  // A leap day can be eight years away across a non-leap century.
  const horizonYears = r.recurrence_type === "annual" ? 8 : OCCURRENCE_HORIZON_YEARS;
  horizon.setFullYear(horizon.getFullYear() + horizonYears);
  const horizonIso = toISODate(horizon);
  const windowEndIso = r.expiration_date && r.expiration_date < horizonIso ? r.expiration_date : horizonIso;
  if (windowStartIso > windowEndIso) return null;

  const windowStart = new Date(`${windowStartIso}T00:00:00`);
  const windowEnd = new Date(`${windowEndIso}T00:00:00`);

  let dates: string[] = [];
  switch (r.recurrence_type) {
    case "daily":
      dates = dailyDates(windowStart, windowEnd);
      break;
    case "monthly_nth_weekday":
      dates = nthWeekdayDates(windowStart, windowEnd, r.recurrence_day_of_week ?? 0, r.recurrence_nth_occurrence ?? 1);
      break;
    case "monthly_day_of_month":
      dates = monthlyDateDates(windowStart, windowEnd, r.recurrence_day_of_month ?? 1);
      break;
    case "annual":
      dates = annualDates(windowStart, windowEnd, r.recurrence_month ?? 1, r.recurrence_day_of_month ?? 1);
      break;
    default:
      return null;
  }
  return dates[0] ?? null;
}

/** Overdue / Due soon / Upcoming / Expired / Archived -- see this
 *  module's own top comment for what each means and why there's no
 *  notification mechanism behind any of it, just a computed read. */
export function reminderDisplayStatus(r: Reminder, todayIso: string): { nextOccurrence: string | null; displayStatus: ReminderDisplayStatus } {
  if (r.status === "archived") return { nextOccurrence: null, displayStatus: "archived" };

  const nextOccurrence = nextReminderOccurrence(r, todayIso);
  if (!nextOccurrence) {
    return { nextOccurrence: null, displayStatus: r.is_recurring ? "expired" : "overdue" };
  }

  const leadWindowStart = r.lead_time_value && r.lead_time_unit
    ? subtractLeadTime(nextOccurrence, r.lead_time_value, r.lead_time_unit)
    : Date.parse(nextOccurrence);
  return { nextOccurrence, displayStatus: Date.parse(todayIso) >= leadWindowStart ? "due_soon" : "upcoming" };
}

/** "Weekly on Mondays, Wednesdays" / "Every 2 weeks on Fridays" /
 *  "Monthly on the 2nd Tuesday" / "Monthly on the 15th" / "Annually on
 *  March 15th" -- null for a one-time reminder (callers show the plain
 *  due date instead). Same phrasing spirit as
 *  `formatAnnouncementRecurrencePhrase` (lib/data/announcements.ts). */
export function formatReminderRecurrencePhrase(r: Reminder): string | null {
  if (!r.is_recurring) return null;
  if (r.recurrence_type === "daily") return "Daily";
  if (r.recurrence_type === "weekly") {
    const days = readWeeklyDays(r.recurrence_days_of_week)
      .sort((a, b) => a - b)
      .map((d) => WEEKDAY_PLURAL_NAMES[d]);
    const interval = r.recurrence_interval_weeks ?? 1;
    if (!days.length || !Number.isInteger(interval) || interval < 1) return null;
    return interval > 1 ? `Every ${interval} weeks on ${days.join(", ")}` : `Weekly on ${days.join(", ")}`;
  }
  if (r.recurrence_type === "monthly_nth_weekday") {
    const nth = NTH_OCCURRENCE_NAMES[(r.recurrence_nth_occurrence ?? 1) - 1];
    const weekday = WEEKDAY_NAMES[r.recurrence_day_of_week ?? 0];
    return nth && weekday ? `Monthly on the ${nth} ${weekday}` : null;
  }
  if (r.recurrence_type === "monthly_day_of_month") {
    const day = r.recurrence_day_of_month ?? 1;
    return Number.isInteger(day) && day >= 1 && day <= 31 ? `Monthly on the ${ordinal(day)}` : null;
  }
  if (r.recurrence_type === "annual") {
    const month = r.recurrence_month ?? 1;
    const day = r.recurrence_day_of_month ?? 1;
    return isAnnualReminderDate(month, day) ? `Annually on ${MONTH_NAMES[month - 1]} ${ordinal(day)}` : null;
  }
  return null;
}

/** Who may edit/archive a given reminder -- its own personal owner, or
 *  (for a calling reminder) whoever created it or currently holds that
 *  calling. Re-checked server-side by every write action; never
 *  enforced via RLS (this app's own established convention -- see
 *  architecture.md section 10). */
export function canManageReminder(r: Reminder, viewerPersonId: string, heldCallingIds: string[]): boolean {
  if (r.scope === "personal") return r.person_id === viewerPersonId;
  return r.created_by_person_id === viewerPersonId || (r.calling_id != null && heldCallingIds.includes(r.calling_id));
}
