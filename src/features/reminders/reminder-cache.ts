import type { QueryClient } from "@tanstack/react-query";
import { invalidateAdminGrid } from "../admin/admin-grid-cache.ts";

export const reminderKey = ["reminders"] as const;

export async function invalidateReminderViews(client: QueryClient) {
  await Promise.all([
    client.invalidateQueries({ queryKey: reminderKey }),
    invalidateAdminGrid(client, "reminders"),
  ]);
}
