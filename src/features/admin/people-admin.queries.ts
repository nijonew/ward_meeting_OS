import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { refreshCallingPlanning } from "@/src/features/callings/planning.queries";
import { refreshRotations } from "@/src/features/rotations/rotations.queries";
import { meetingDashboardKey } from "@/src/features/meetings/meeting.queries";
import { getPeopleAdminData, getPeopleMergeComparison } from "./people-admin.functions";
import type { PeopleAdminTool } from "./people-admin.shared";

export const peopleAdminKey = ["people-admin"] as const;
export const peopleAdminQuery = (tool: PeopleAdminTool) => queryOptions({
  queryKey: [...peopleAdminKey, tool],
  queryFn: () => getPeopleAdminData({ data: tool }),
});
export const mergeComparisonQuery = (keepId: string, removeId: string) => queryOptions({
  queryKey: [...peopleAdminKey, "comparison", keepId, removeId],
  queryFn: () => getPeopleMergeComparison({ data: { keepId, removeId } }),
});

export async function loadPeopleAdmin(client: QueryClient, tool: PeopleAdminTool, next: string) {
  const result = await client.fetchQuery(peopleAdminQuery(tool));
  if (result.status === "signed-out") throw redirect({ to: "/login", search: { next } });
  return result;
}

export async function refreshPeopleAdmin(client: QueryClient) {
  await Promise.all([
    refreshCallingPlanning(client),
    refreshRotations(client),
    ...[peopleAdminKey, ["session"], ["admin-tables"], ["admin-grid"], ["admin-grid-page"], meetingDashboardKey,
      ["meeting-tools"], ["home", "public-program"], ["submit"], ["rabnm-planning"], ["reminders"]].map((queryKey) =>
      client.invalidateQueries({ queryKey })),
  ]);
}
