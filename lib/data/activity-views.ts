import { getMountainTimeNow } from "./timezone";
import { getYouthActivities, readYouthActivityRows } from "./youth-activities";
import { selectActivitiesForView, type ActivityView } from "./activity-view-data";
export type { ActivityView } from "./activity-view-data";

export async function getActivitiesForView(view: ActivityView, options?: { skipSweeps?: boolean }) {
  const rows = options?.skipSweeps ? await readYouthActivityRows() : await getYouthActivities();
  return selectActivitiesForView(rows, view, getMountainTimeNow().dateIso);
}
