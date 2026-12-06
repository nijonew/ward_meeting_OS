import type { QueryClient } from "@tanstack/react-query";

export async function invalidateYouthActivitySchedule(client: QueryClient, pageRefetch: "active" | "none" = "active") {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["youth-activities"] }),
    client.invalidateQueries({ queryKey: ["class-activity-grid"] }),
    client.invalidateQueries({ queryKey: ["youth-activity-view"], refetchType: pageRefetch }),
    client.invalidateQueries({ queryKey: ["class-activity-page"], refetchType: pageRefetch }),
    client.invalidateQueries({ queryKey: ["scheduled-events"] }),
    client.invalidateQueries({ queryKey: ["calendar"] }),
  ]);
}
