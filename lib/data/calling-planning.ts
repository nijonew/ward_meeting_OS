export type { CallingPlanningRow, CallingOption } from "./calling-planning-shared";

export interface CallableCallingItem {
  /** calling_planning.id -- what Ward Business's pull/un-pull actions
   *  key off (app/meetings/[id]/ward-business-actions.ts). */
  id: string;
  callingId: string;
  callingName: string;
  personId: string;
  personName: string;
  /** calling_status/release_status is already "To Announce in
   *  Sacrament" -- surfaced first, as a ready-made suggestion. */
  ready: boolean;
}
