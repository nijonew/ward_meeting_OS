import { createClient } from "@/lib/supabase/server";
import { REMINDER_RECURRENCE_TYPES, type ReminderRecurrenceType, type LeadTimeUnit } from "./reminder-constants";
import type { Reminder, ReminderScope, ReminderWithCalling } from "./reminder-rules";

export * from "./reminder-rules";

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
