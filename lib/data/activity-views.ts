import { explodeActivitiesByClass } from "@/lib/data/class-activities-shared";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { getYouthActivities, readYouthActivityRows, type YouthActivityRow } from "@/lib/data/youth-activities";

/**
 * The four read-only Youth Activities views, resolved in one place
 * (2026-12-02).
 *
 * Each of the four pages used to do its own `getYouthActivities()` +
 * date filter + (for Upcoming) `explodeActivitiesByClass` inline. That
 * was fine while the page was the only reader, but ActivitiesTable now
 * refetches its own rows through TanStack Query, and a second copy of
 * each page's filtering living in a query action is exactly the kind of
 * duplication that silently drifts. Both the page and the query action
 * call this instead.
 */
export type ActivityView = "upcoming" | "combined-ym" | "combined-ym-yw" | "combined-yw";

/** The `group_name` each Combined view pins to. Upcoming has none -- it
 *  shows every group, re-attributed per class. */
const GROUP_NAME_BY_VIEW: Record<Exclude<ActivityView, "upcoming">, string> = {
  "combined-ym": "Combined YM",
  "combined-ym-yw": "Combined YM/YW",
  "combined-yw": "Combined YW",
};

export async function getActivitiesForView(
  view: ActivityView,
  options?: {
    /** Skip the generate/cancel/placeholder sweeps. Set by the client
     *  refetch path: the page's own server render already ran them on
     *  entry, and those sweeps write -- see readYouthActivityRows. */
     skipSweeps?: boolean;
  }
): Promise<YouthActivityRow[]> {
  const all = options?.skipSweeps ? await readYouthActivityRows() : await getYouthActivities();

  // Mountain Time, not the server's UTC clock -- an activity scheduled
  // for tonight must not drop out of "upcoming" several hours before
  // it's actually over. Same reasoning as every other date gate in this
  // app (see lib/data/timezone.ts).
  const today = getMountainTimeNow().dateIso;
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
