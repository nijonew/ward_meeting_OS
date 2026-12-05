import { createClient } from "@/lib/supabase/server";
import {
  dailyDates,
  weeklyIntervalDates,
  nthWeekdayDates,
  monthlyDateDates,
  annualDates,
  ordinal,
  toISODate,
  WEEKDAY_NAMES,
  WEEKDAY_PLURAL_NAMES,
  NTH_OCCURRENCE_NAMES,
} from "@/lib/data/cadence";
import { MONTH_NAMES, REMINDER_RECURRENCE_TYPES, type ReminderRecurrenceType, type LeadTimeUnit } from "@/lib/data/reminder-constants";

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
}

export type ReminderDisplayStatus = "overdue" | "due_soon" | "upcoming" | "expired" | "archived";

const OCCURRENCE_HORIZON_YEARS = 2;

function subtractLeadTime(dueIso: string, value: number, unit: LeadTimeUnit): string {
  const d = new Date(`${dueIso}T00:00:00`);
  if (unit === "days") d.setDate(d.getDate() - value);
  else if (unit === "weeks") d.setDate(d.getDate() - value * 7);
  else d.setMonth(d.getMonth() - value);
  return toISODate(d);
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
  const horizon = new Date(`${todayIso}T00:00:00`);
  horizon.setFullYear(horizon.getFullYear() + OCCURRENCE_HORIZON_YEARS);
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
    case "weekly":
      // Anchored to the reminder's own real start_date, NOT windowStart
      // -- windowStart moves forward with "today," and anchoring the
      // every-Nth-week interval to a moving point would silently drift
      // the cycle's phase every time this is recomputed. See
      // weeklyIntervalDates' own doc comment (lib/data/cadence.ts).
      dates = weeklyIntervalDates(
        windowStart,
        windowEnd,
        (r.recurrence_days_of_week ?? "")
          .split(",")
          .filter(Boolean)
          .map(Number)
          .filter((n) => n >= 0 && n <= 6),
        r.recurrence_interval_weeks ?? 1,
        new Date(`${r.start_date}T00:00:00`)
      );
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

  const leadWindowStart =
    r.lead_time_value && r.lead_time_unit ? subtractLeadTime(nextOccurrence, r.lead_time_value, r.lead_time_unit) : nextOccurrence;
  return { nextOccurrence, displayStatus: todayIso >= leadWindowStart ? "due_soon" : "upcoming" };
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
    const days = (r.recurrence_days_of_week ?? "")
      .split(",")
      .filter(Boolean)
      .map(Number)
      .sort((a, b) => a - b)
      .map((d) => WEEKDAY_PLURAL_NAMES[d]);
    const interval = r.recurrence_interval_weeks ?? 1;
    return interval > 1 ? `Every ${interval} weeks on ${days.join(", ")}` : `Weekly on ${days.join(", ")}`;
  }
  if (r.recurrence_type === "monthly_nth_weekday") {
    const nth = NTH_OCCURRENCE_NAMES[(r.recurrence_nth_occurrence ?? 1) - 1] ?? "1st";
    return `Monthly on the ${nth} ${WEEKDAY_NAMES[r.recurrence_day_of_week ?? 0]}`;
  }
  if (r.recurrence_type === "monthly_day_of_month") {
    return `Monthly on the ${ordinal(r.recurrence_day_of_month ?? 1)}`;
  }
  if (r.recurrence_type === "annual") {
    return `Annually on ${MONTH_NAMES[(r.recurrence_month ?? 1) - 1]} ${ordinal(r.recurrence_day_of_month ?? 1)}`;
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

interface RawReminderRow extends Reminder {
  callings: { name: string } | null;
}

function mapReminderRow(row: RawReminderRow): ReminderWithCalling {
  const { callings, ...reminder } = row;
  return { ...reminder, calling_name: callings?.name ?? null };
}

/** Every reminder the viewer can see: their own personal ones, plus
 *  every calling reminder for whichever callings they currently hold
 *  (`callings.current_holder_id` is single-valued per row, confirmed
 *  -- a plain equality list, not a membership join). */
export async function getMyReminders(
  personId: string,
  heldCallingIds: string[]
): Promise<{ personal: ReminderWithCalling[]; byCalling: ReminderWithCalling[] }> {
  const supabase = await createClient();

  const [personalRes, callingRes] = await Promise.all([
    supabase.from("reminders").select("*, callings(name)").eq("scope", "personal").eq("person_id", personId),
    heldCallingIds.length > 0
      ? supabase.from("reminders").select("*, callings(name)").eq("scope", "calling").in("calling_id", heldCallingIds)
      : Promise.resolve({ data: [] }),
  ]);

  return {
    personal: ((personalRes.data ?? []) as RawReminderRow[]).map(mapReminderRow),
    byCalling: ((callingRes.data ?? []) as RawReminderRow[]).map(mapReminderRow),
  };
}

export async function getReminderById(id: string): Promise<ReminderWithCalling | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("reminders").select("*, callings(name)").eq("id", id).maybeSingle();
  return data ? mapReminderRow(data as RawReminderRow) : null;
}

export interface HeldCalling {
  id: string;
  name: string;
}

/** Every active calling `personId` currently holds -- used both to
 *  resolve which calling reminders a viewer should see, and to offer
 *  as "which calling is this for" when they manage someone else's
 *  calling reminder. */
export async function getCallingsHeldByPerson(personId: string): Promise<HeldCalling[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("callings").select("id, name").eq("current_holder_id", personId).eq("active", true);
  return (data ?? []) as HeldCalling[];
}

export interface ParsedReminderFields {
  title: string;
  body: string | null;
  scope: ReminderScope;
  calling_id: string | null;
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
}

/** Validate + read a submitted Reminder form (mirrors
 *  `parseAnnouncementFormData`'s own shape, lib/data/announcements.ts)
 *  -- shared between create (`submitReminder`) and edit
 *  (`updateReminder`) so the two can't drift on how a field is read. */
export function parseReminderFormData(formData: FormData): ParsedReminderFields | { error: string } {
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim() || null;
  const scopeRaw = String(formData.get("scope") ?? "").trim();
  const scope: ReminderScope | null = scopeRaw === "calling" ? "calling" : scopeRaw === "personal" ? "personal" : null;
  const callingId = String(formData.get("calling_id") ?? "").trim() || null;

  if (!title) return { error: "A title is required." };
  if (!scope) return { error: "Choose Personal or Calling." };
  if (scope === "calling" && !callingId) return { error: "Choose which calling this reminder is for." };

  // Same hidden-fallback-before-the-real-checkbox pattern as
  // RecurrenceToggle (components/submit/RecurrenceFields.tsx) --
  // getAll's LAST entry is the real submitted state.
  const isRecurringValues = formData.getAll("is_recurring");
  const isRecurring = isRecurringValues[isRecurringValues.length - 1] === "on";

  const startDateRaw = String(formData.get("start_date") ?? "").trim();
  const startDate = startDateRaw || new Date().toISOString().slice(0, 10);
  const expirationDate = String(formData.get("expiration_date") ?? "").trim() || null;

  let dueDate: string | null = null;
  let recurrenceType: ReminderRecurrenceType | null = null;
  let intervalWeeks: number | null = null;
  let daysOfWeek: string | null = null;
  let nthOccurrence: number | null = null;
  let dayOfWeek: number | null = null;
  let dayOfMonth: number | null = null;
  let month: number | null = null;

  if (isRecurring) {
    const recurrenceRaw = String(formData.get("recurrence_type") ?? "").trim();
    if (!REMINDER_RECURRENCE_TYPES.some((r) => r.value === recurrenceRaw)) return { error: "Choose how this repeats." };
    recurrenceType = recurrenceRaw as ReminderRecurrenceType;

    if (recurrenceType === "weekly") {
      const days = formData
        .getAll("recurrence_days_of_week")
        .map(String)
        .filter(Boolean)
        .map(Number)
        .filter((n) => n >= 0 && n <= 6);
      if (days.length === 0) return { error: "Choose at least one day of the week." };
      daysOfWeek = days.join(",");
      const intervalRaw = formData.get("recurrence_interval_weeks");
      intervalWeeks = intervalRaw ? Math.max(1, Number(intervalRaw)) : 1;
    } else if (recurrenceType === "monthly_nth_weekday") {
      const nthRaw = formData.get("recurrence_nth_occurrence");
      const dayRaw = formData.get("recurrence_day_of_week");
      if (nthRaw === null || nthRaw === "") return { error: "Choose 1st through 5th." };
      if (dayRaw === null || dayRaw === "") return { error: "Choose a day of the week." };
      nthOccurrence = Number(nthRaw);
      dayOfWeek = Number(dayRaw);
    } else if (recurrenceType === "monthly_day_of_month") {
      const domRaw = formData.get("recurrence_day_of_month");
      if (domRaw === null || domRaw === "") return { error: "Enter a day of the month." };
      dayOfMonth = Number(domRaw);
    } else if (recurrenceType === "annual") {
      const monthRaw = formData.get("recurrence_month");
      const domRaw = formData.get("recurrence_day_of_month");
      if (monthRaw === null || monthRaw === "") return { error: "Choose a month." };
      if (domRaw === null || domRaw === "") return { error: "Enter a day of the month." };
      month = Number(monthRaw);
      dayOfMonth = Number(domRaw);
    }
  } else {
    dueDate = String(formData.get("due_date") ?? "").trim() || null;
    if (!dueDate) return { error: "Choose a due date, or mark this as recurring." };
  }

  const leadValueRaw = String(formData.get("lead_time_value") ?? "").trim();
  const leadUnitRaw = String(formData.get("lead_time_unit") ?? "").trim();
  let leadTimeValue: number | null = null;
  let leadTimeUnit: LeadTimeUnit | null = null;
  if (leadValueRaw && leadUnitRaw) {
    leadTimeValue = Number(leadValueRaw);
    if (!Number.isFinite(leadTimeValue) || leadTimeValue <= 0) return { error: "Enter a positive lead time." };
    leadTimeUnit = leadUnitRaw as LeadTimeUnit;
  }

  return {
    title,
    body,
    scope,
    calling_id: scope === "calling" ? callingId : null,
    is_recurring: isRecurring,
    due_date: dueDate,
    start_date: startDate,
    expiration_date: expirationDate,
    recurrence_type: recurrenceType,
    recurrence_interval_weeks: intervalWeeks,
    recurrence_days_of_week: daysOfWeek,
    recurrence_nth_occurrence: nthOccurrence,
    recurrence_day_of_week: dayOfWeek,
    recurrence_day_of_month: dayOfMonth,
    recurrence_month: month,
    lead_time_value: leadTimeValue,
    lead_time_unit: leadTimeUnit,
  };
}
