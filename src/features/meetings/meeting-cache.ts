import type { QueryClient } from "@tanstack/react-query";
import { invalidateAdminGrid } from "../admin/admin-grid-cache.ts";
import { announcementInboxKey } from "../announcements/announcement-cache.ts";

export const meetingDashboardKey = ["meeting-dashboard"] as const;
export const meetingsKey = ["meetings"] as const;
export const meetingKey = (id: string) => [...meetingsKey, id] as const;

export async function invalidateAgendaViews(client: QueryClient, meetingIds: readonly string[] | "all") {
  const affectedMeetings = meetingIds === "all" ? [meetingsKey] : meetingIds.map(meetingKey);
  await Promise.all([
    client.invalidateQueries({ queryKey: announcementInboxKey }),
    client.invalidateQueries({ queryKey: meetingDashboardKey }),
    ...affectedMeetings.map((queryKey) => client.invalidateQueries({ queryKey })),
  ]);
}

export function invalidateAgendaGrids(client: QueryClient) {
  return invalidateAdminGrid(client, "agenda_items");
}
