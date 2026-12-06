import { queryOptions, type QueryClient } from "@tanstack/react-query";
import type { ActivityView } from "@/lib/data/activity-view-data";
import { getYouthActivityAccess, getYouthActivityView } from "./youth-activities.functions";

export const activityPages = {
  upcoming: { title: "Upcoming youth activities", group: undefined },
  "combined-ym": { title: "Combined Young Men activities", group: "Combined YM" },
  "combined-yw": { title: "Combined Young Women activities", group: "Combined YW" },
  "combined-ym-yw": { title: "Combined Young Men and Young Women activities", group: "Combined YM/YW" },
} as const;

export const youthActivityAccessQuery = queryOptions({
  queryKey: ["youth-activity-access"],
  queryFn: () => getYouthActivityAccess(),
});

export function viewQuery(view: ActivityView, readonly: boolean) {
  return queryOptions({
    queryKey: ["youth-activity-view", view, readonly],
    queryFn: () => getYouthActivityView({ data: { view, readonly } }),
  });
}

export async function loadYouthActivityView(client: QueryClient, view: ActivityView, readonly: boolean) {
  const query = viewQuery(view, readonly);
  const result = await client.fetchQuery({ ...query, queryFn: () => getYouthActivityView({ data: { view, readonly, prepare: true } }) });
  if (result.status === "ready") client.setQueryData(["youth-activities", view, readonly ? "view" : "planning"], result.rows);
  return result;
}
