import { LEAD_TIME_UNITS, REMINDER_RECURRENCE_TYPES, type ReminderRecurrenceType, type LeadTimeUnit } from "./reminder-constants";
import type { ReminderScope } from "./reminder-rules";
import { getMountainTimeNow } from "./timezone";

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function integerField(value: FormDataEntryValue | null, min: number, max: number) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : null;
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
  const startDate = startDateRaw || getMountainTimeNow().dateIso;
  const expirationDate = String(formData.get("expiration_date") ?? "").trim() || null;

  if (!isDate(startDate) || (expirationDate && !isDate(expirationDate))) return { error: "Enter valid start and expiration dates." };
  if (expirationDate && expirationDate < startDate) return { error: "Expiration can’t be before the start date." };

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
      const days = formData.getAll("recurrence_days_of_week").map((value) => integerField(value, 0, 6));
      if (days.length === 0 || days.some((day) => day === null)) return { error: "Choose valid days of the week." };
      daysOfWeek = [...new Set(days)].join(",");
      const intervalRaw = formData.get("recurrence_interval_weeks");
      intervalWeeks = intervalRaw ? integerField(intervalRaw, 1, 2147483647) : 1;
      if (intervalWeeks === null) return { error: "Enter a positive whole number of weeks." };
    } else if (recurrenceType === "monthly_nth_weekday") {
      nthOccurrence = integerField(formData.get("recurrence_nth_occurrence"), 1, 5);
      dayOfWeek = integerField(formData.get("recurrence_day_of_week"), 0, 6);
      if (nthOccurrence === null || dayOfWeek === null) return { error: "Choose a weekday and an occurrence from 1st to 5th." };
    } else if (recurrenceType === "monthly_day_of_month" || recurrenceType === "annual") {
      dayOfMonth = integerField(formData.get("recurrence_day_of_month"), 1, 31);
      if (dayOfMonth === null) return { error: "Choose a day from 1 to 31." };
      if (recurrenceType === "annual") {
        month = integerField(formData.get("recurrence_month"), 1, 12);
        if (month === null) return { error: "Choose a month." };
        // Use a leap year so February 29 is allowed while dates such as April 31 are rejected.
        if (dayOfMonth > new Date(Date.UTC(2000, month, 0)).getUTCDate()) {
          return { error: "Choose a day that exists in that month." };
        }
      }
    }
  } else {
    dueDate = String(formData.get("due_date") ?? "").trim() || null;
    if (!dueDate || !isDate(dueDate)) return { error: "Choose a valid due date or set a recurrence." };
  }

  const leadValueRaw = String(formData.get("lead_time_value") ?? "").trim();
  const leadUnitRaw = String(formData.get("lead_time_unit") ?? "").trim();
  let leadTimeValue: number | null = null;
  let leadTimeUnit: LeadTimeUnit | null = null;
  if (leadValueRaw || leadUnitRaw) {
    leadTimeValue = integerField(leadValueRaw, 1, 2147483647);
    leadTimeUnit = LEAD_TIME_UNITS.find(({ value }) => value === leadUnitRaw)?.value ?? null;
    if (!leadTimeValue || !leadTimeUnit) return { error: "Enter a positive whole number and a unit for the lead time." };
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
