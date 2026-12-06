import { explodeActivitiesByClass } from "./class-activities-shared";
import type { YouthActivityRow } from "./youth-activities";

export type ActivityView = "upcoming" | "combined-ym" | "combined-ym-yw" | "combined-yw";

/** The `group_name` each Combined view pins to. Upcoming has none -- it
 *  shows every group, re-attributed per class. */
const GROUP_NAME_BY_VIEW: Record<Exclude<ActivityView, "upcoming">, string> = {
  "combined-ym": "Combined YM",
  "combined-ym-yw": "Combined YM/YW",
  "combined-yw": "Combined YW",
};

export function selectActivitiesForView(all: YouthActivityRow[], view: ActivityView, today: string): YouthActivityRow[] {
  const upcoming = all.filter((a) => a.activity_date >= today);

  if (view === "upcoming") {
    // Re-attributes each Combined row to every class it actually
    // applies to (up to 6 rows for one Combined YM/YW date) and folds
    // which Combined type it came from into the Notes column. Scoped to
    // this view only -- the three Combined views deliberately show the
    // one real shared row instead.
    return explodeActivitiesByClass(upcoming);
  }

  return upcoming.filter((a) => a.group_name === GROUP_NAME_BY_VIEW[view]);
}
