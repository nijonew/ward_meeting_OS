/**
 * Pure vocabulary for the Reminders feature (2026-12-06) -- no
 * `createClient` import, so this is safe for a Client Component
 * (`components/reminders/RecurrenceFields.tsx`/`ReminderForm.tsx`) to
 * import directly, same split this app already uses elsewhere (e.g.
 * `class-activities-shared.ts`, `sacrament-program-shared.ts`) to keep
 * server-only code out of the client bundle.
 *
 * A genuinely richer recurrence vocabulary than Announcements'
 * (`lib/data/announcement-constants.ts`'s `ANNOUNCEMENT_RECURRENCE_TYPES`)
 * -- the user's own request named "certain days of the week" (plural)
 * and "every xth week" (an interval), both folded into one `weekly`
 * shape alongside `recurrence_days_of_week`/`recurrence_interval_weeks`,
 * plus a new `annual` shape ("nth month of the year") Announcements
 * never needed. `monthly_nth_weekday`/`monthly_day_of_month` reuse the
 * exact same two shapes/vocabulary Announcements already has.
 */

export const REMINDER_RECURRENCE_TYPES = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly (certain days, every Nth week)" },
  { value: "monthly_nth_weekday", label: "Monthly (same weekday, e.g. \"2nd Tuesday\")" },
  { value: "monthly_day_of_month", label: "Monthly (same date, e.g. \"the 15th\")" },
  { value: "annual", label: "Annually" },
] as const;

export type ReminderRecurrenceType = (typeof REMINDER_RECURRENCE_TYPES)[number]["value"];

export const LEAD_TIME_UNITS = [
  { value: "days", label: "day(s)" },
  { value: "weeks", label: "week(s)" },
  { value: "months", label: "month(s)" },
] as const;

export type LeadTimeUnit = (typeof LEAD_TIME_UNITS)[number]["value"];

export function isAnnualReminderDate(month: number, day: number): boolean {
  // A leap reference year allows February 29.
  return Number.isInteger(month) && month >= 1 && month <= 12 &&
    Number.isInteger(day) && day >= 1 && day <= new Date(Date.UTC(2000, month, 0)).getUTCDate();
}

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;
