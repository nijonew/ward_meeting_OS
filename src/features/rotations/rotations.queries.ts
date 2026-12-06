import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { getRotationGrid, getRotationWorkspace } from "./rotations.functions";
import type { rotationSearch } from "./rotations-shared";

export const rotationKey = ["assignment-rotations"] as const;
export const rotationWorkspaceQuery = queryOptions({
  queryKey: [...rotationKey, "workspace"],
  queryFn: () => getRotationWorkspace(),
});

export function rotationGridQuery(search: ReturnType<typeof rotationSearch>) {
  return queryOptions({
    queryKey: [...rotationKey, "grid", search.type ?? "sacrament-meeting", search.through ?? null],
    queryFn: () => getRotationGrid({ data: search }),
  });
}

export async function refreshRotations(client: QueryClient) {
  await Promise.all([
    client.invalidateQueries({ queryKey: rotationKey }),
    client.invalidateQueries({ queryKey: ["meetings"] }),
    client.invalidateQueries({ queryKey: ["speaker-prayer-history"] }),
    client.invalidateQueries({ queryKey: ["meeting-reminder-email", "draft"] }),
  ]);
}
