/**
 * Pure vocabulary for the YM/YW Weekly Activity Type table (migration
 * 121, 2026-12-06) -- no `createClient` import, so this is safe for a
 * Client Component (`components/youth-activities/WeeklyActivityTypesForm.tsx`)
 * to import directly, same split this app already uses elsewhere
 * (e.g. `reminder-constants.ts`, `class-activities-shared.ts`) to keep
 * server-only code out of the client bundle.
 */

export const YM_WEEKLY_TYPES = [
  { value: "quorum", label: "Quorum" },
  { value: "combined_ym", label: "Combined YM" },
  { value: "combined_ym_yw", label: "Combined YM/YW" },
] as const;

export const YW_WEEKLY_TYPES = [
  { value: "class", label: "Class" },
  { value: "combined_yw", label: "Combined YW" },
  { value: "combined_ym_yw", label: "Combined YM/YW" },
] as const;

export const WEEKLY_ACTIVITY_WEEK_NUMBERS = [1, 2, 3, 4, 5] as const;

export type YouthWeeklyGroup = "YM" | "YW";
