export interface YouthActivityRow {
  id: string;
  activity_date: string;
  activity_time: string | null;
  title: string;
  group_name: string;
  planning_group: string | null;
  location: string | null;
  development_category: string | null;
  youth_lead: string | null;
  advisor_lead: string | null;
  notes: string | null;
  status: string;
  confirmed: boolean;
  cancelled: boolean;
  cancellation_note: string | null;
  /** UI-only, never a real column -- set only by
   *  `explodeActivitiesByClass` (lib/data/class-activities-shared.ts)
   *  on a row it drew from a shared Combined activity, naming which
   *  one. Absent (undefined) on every plain row straight from this
   *  function's own query. */
  source_group_name?: string | null;
}
