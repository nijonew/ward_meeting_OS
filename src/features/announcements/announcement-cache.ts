import type { QueryClient } from "@tanstack/react-query";
import { invalidateAdminGrid } from "../admin/admin-grid-cache.ts";

export const announcementsKey = ["announcements"] as const;
export const announcementInboxKey = [...announcementsKey, "inbox"] as const;

export async function invalidateAnnouncementViews(client: QueryClient) {
  await Promise.all([
    client.invalidateQueries({ queryKey: announcementsKey }),
    client.invalidateQueries({ queryKey: ["calendar"] }),
    client.invalidateQueries({ queryKey: ["meetings"] }),
  ]);
}

export function invalidateAnnouncementGrids(client: QueryClient) {
  return invalidateAdminGrid(client, "announcements");
}
