import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { refreshRabnm } from "@/src/features/rabnm/rabnm.queries";
import { getCallingPlanningOptions, getCallingPlanningRows, getOpenCallingIds } from "./planning.functions";
import { callingKey } from "./roster.queries";

export const callingPlanningKey = ["calling-planning"] as const;
export const callingPlanningOptionsQuery = queryOptions({
  queryKey: [...callingPlanningKey, "options"],
  queryFn: () => getCallingPlanningOptions(),
  staleTime: 30_000,
});

export function callingPlanningRowsQuery(calling?: string) {
  return queryOptions({
    queryKey: [...callingPlanningKey, calling ?? null],
    queryFn: () => getCallingPlanningRows({ data: calling }),
    staleTime: 30_000,
  });
}

export function openCallingIdsQuery(ids: string[]) {
  const sortedIds = [...ids].sort();
  return queryOptions({
    queryKey: [...callingPlanningKey, "open", sortedIds],
    queryFn: () => getOpenCallingIds({ data: sortedIds }),
  });
}

export async function refreshCallingPlanning(client: QueryClient, meetingId?: string) {
  await Promise.all([
    client.invalidateQueries({ queryKey: callingPlanningKey }),
    client.invalidateQueries({ queryKey: callingKey }),
    ...(meetingId ? [refreshRabnm(client, meetingId)] : []),
  ]);
}
