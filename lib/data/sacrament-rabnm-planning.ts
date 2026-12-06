import { createClient } from "@/lib/supabase/server";
import { RABNM_PLANNING_TYPES } from "@/lib/data/sacrament-constants";

import { readRabnmPlanning, type RabnmPlanningType } from "./sacrament-rabnm-planning-read";
export type { RabnmPlanningType, RabnmPlanningRow } from "./sacrament-rabnm-planning-read";

export async function getRabnmPlanningPool() {
  return readRabnmPlanning(await createClient());
}

export interface CallableRabnmItem {
  /** sacrament_rabnm_planning.id -- what Ward Business's pull/remove
   *  actions key off (pullRabnmPlanningIntoMeeting). */
  id: string;
  type: RabnmPlanningType;
  label: string;
}

/**
 * Every not-yet-announced pool row, flattened and labeled for Ward
 * Business's single "Add to Ward Business" dropdown (an <optgroup>
 * per category) -- the RABNM-planning counterpart to
 * getCallableCallingPlanningItems.
 */
export async function getCallableRabnmPlanningItems(): Promise<CallableRabnmItem[]> {
  const pool = await getRabnmPlanningPool();
  const items: CallableRabnmItem[] = [];

  for (const category of RABNM_PLANNING_TYPES) {
    for (const row of pool[category.value]) {
      const peopleLabel = row.people.map((p) => p.name).join(", ");
      const label = [peopleLabel, row.detail].filter(Boolean).join(" -- ") || "(no detail)";
      items.push({ id: row.id, type: category.value, label });
    }
  }

  return items;
}
