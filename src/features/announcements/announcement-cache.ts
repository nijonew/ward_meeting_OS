import type { QueryClient } from "@tanstack/react-query";

export const announcementsKey = ["announcements"] as const;
export const announcementInboxKey = [...announcementsKey, "inbox"] as const;

export async function invalidateAnnouncementViews(client: QueryClient) {
  await Promise.all([
    client.invalidateQueries({ queryKey: announcementsKey }),
    client.invalidateQueries({ queryKey: ["calendar"] }),
    client.invalidateQueries({ queryKey: ["meetings"] }),
  ]);
}

export async function invalidateAnnouncementGrids(client: QueryClient) {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["admin-grid-page", "announcements"] }),
    client.invalidateQueries({ queryKey: ["admin-grid", "announcements"] }),
  ]);
}
