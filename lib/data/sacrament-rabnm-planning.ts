import type { RabnmPlanningType } from "./sacrament-rabnm-planning-read";
export type { RabnmPlanningRow, RabnmPlanningType } from "./sacrament-rabnm-planning-read";

export interface CallableRabnmItem {
  /** sacrament_rabnm_planning.id -- what Ward Business's pull/remove
   *  actions key off (pullRabnmPlanningIntoMeeting). */
  id: string;
  type: RabnmPlanningType;
  label: string;
}
