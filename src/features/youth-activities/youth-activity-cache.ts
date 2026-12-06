import type { QueryClient } from "@tanstack/react-query";

export async function invalidateYouthActivitySchedule(client: QueryClient) {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["class-activity-grid"] }),
    client.invalidateQueries({ queryKey: ["youth-activity-view"] }),
    client.invalidateQueries({ queryKey: ["class-activity-page"] }),
    client.invalidateQueries({ queryKey: ["scheduled-events"] }),
    client.invalidateQueries({ queryKey: ["calendar"] }),
  ]);
}
