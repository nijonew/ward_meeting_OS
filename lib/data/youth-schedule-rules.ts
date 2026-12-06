import { toISODate } from "./cadence";

export const ROTATION_KEYS = ["combined_ym", "combined_ym_yw", "combined_yw"] as const;
export type RotationKey = (typeof ROTATION_KEYS)[number];

export const ROTATION_LABELS: Record<RotationKey, string> = {
  combined_ym: "Combined YM",
  combined_ym_yw: "Combined YM/YW",
  combined_yw: "Combined YW",
};

/** Which real activity/activities a given week-of-month (1-5) needs,
 *  derived from that week's own YM/YW types -- see this file's own
 *  top comment for the full reasoning. Either side flagging
 *  "combined_ym_yw" always wins outright (one joint activity,
 *  regardless of what the other side says); otherwise each side's
 *  own "combined_<x>" independently produces its own target, so a
 *  week can resolve to 0, 1, or 2 real activities. */
export function resolveWeeklyTargets(ymType: string, ywType: string): { key: RotationKey; groupName: string }[] {
  if (ymType === "combined_ym_yw" || ywType === "combined_ym_yw") {
    return [{ key: "combined_ym_yw", groupName: "Combined YM/YW" }];
  }

  const targets: { key: RotationKey; groupName: string }[] = [];
  if (ymType === "combined_ym") targets.push({ key: "combined_ym", groupName: "Combined YM" });
  if (ywType === "combined_yw") targets.push({ key: "combined_yw", groupName: "Combined YW" });
  return targets;
}

/** Every Wednesday between start and end (inclusive), tagged with which
 *  occurrence (1st..5th) of that weekday it is within its own month. */
export function wednesdaysWithOccurrence(start: Date, end: Date): { date: string; nth: number }[] {
  const results: { date: string; nth: number }[] = [];
  const d = new Date(start);
  while (d.getDay() !== 3) d.setDate(d.getDate() + 1); // 3 = Wednesday

  while (d <= end) {
    results.push({ date: toISODate(d), nth: Math.ceil(d.getDate() / 7) });
    d.setDate(d.getDate() + 7);
  }
  return results;
}
