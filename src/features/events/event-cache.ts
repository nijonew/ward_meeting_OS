import type { QueryClient } from "@tanstack/react-query";

export const wardEventWorkspaceKey = ["ward-events"] as const;
export const scheduledEventsKey = ["scheduled-events"] as const;

export async function invalidateWardEventViews(client: QueryClient) {
  await Promise.all([
    client.invalidateQueries({ queryKey: wardEventWorkspaceKey }),
    client.invalidateQueries({ queryKey: [...scheduledEventsKey, "both"] }),
    client.invalidateQueries({ queryKey: [...scheduledEventsKey, "ward"] }),
    client.invalidateQueries({ queryKey: ["calendar"] }),
  ]);
}
