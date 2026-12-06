import { createClient } from "@/lib/supabase/server";
import { runYouthActivitySweeps } from "./youth-activities";
import { readClassActivityGrid } from "./class-activity-grid-read";

export { ACTIVITY_CLASSES, classesForCombinedGroup } from "./class-activities-shared";
export type { ClassActivityRow } from "./class-activity-grid-read";

export async function getClassActivityGrid(className: string, through: string, options?: { skipSweeps?: boolean }) {
  if (!options?.skipSweeps) await runYouthActivitySweeps();
  return readClassActivityGrid(await createClient(), className, through);
}
