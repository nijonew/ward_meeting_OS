import type { QueryClient } from "@tanstack/react-query";
import { invalidateAdminGrid } from "../admin/admin-grid-cache.ts";
import { announcementInboxKey } from "../announcements/announcement-cache.ts";
import { invalidateYouthActivitySchedule } from "../youth-activities/youth-activity-cache.ts";

export const meetingDashboardKey = ["meeting-dashboard"] as const;
export const meetingsKey = ["meetings"] as const;
export const meetingKey = (id: string) => [...meetingsKey, id] as const;

export const homePageKey = ["home"] as const;
export const agendaSubmissionOptionsKey = ["agenda-submission-options"] as const;

export async function invalidateMeetingAccessViews(client: QueryClient) {
  await Promise.all([
    client.invalidateQueries({ queryKey: homePageKey }),
    client.invalidateQueries({ queryKey: meetingDashboardKey }),
    client.invalidateQueries({ queryKey: agendaSubmissionOptionsKey }),
    client.invalidateQueries({ queryKey: ["meeting-tools"] }),
    client.invalidateQueries({ queryKey: meetingsKey }),
  ]);
}

export async function invalidateMeetingSchedule(client: QueryClient, meetingId?: string) {
  await Promise.all([
    client.invalidateQueries({ queryKey: meetingDashboardKey }),
    client.invalidateQueries({ queryKey: meetingId ? meetingKey(meetingId) : meetingsKey }),
    client.invalidateQueries({ queryKey: homePageKey }),
    client.invalidateQueries({ queryKey: ["calendar"] }),
  ]);
}

export async function invalidateMeetingCancellationTargets(client: QueryClient, form: FormData) {
  const queries: Promise<void>[] = [];
  if (form.has("meeting_type_slugs")) queries.push(invalidateMeetingSchedule(client));
  if (form.get("cancel_youth_activities") === "on") queries.push(invalidateYouthActivitySchedule(client));
  if (form.get("cancel_second_hour_classes") === "on") {
    queries.push(
      client.invalidateQueries({ queryKey: ["teaching-schedules"] }),
      client.invalidateQueries({ queryKey: ["teaching-grid"] }),
    );
  }
  await Promise.all(queries);
}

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

export async function invalidateSacramentPlanning(
  client: QueryClient,
  meetingId: string,
  tables: readonly string[] = [],
) {
  const changesAssignments = tables.some((table) =>
    table === "sacrament_assignments" || table === "sacrament_speakers_adults" || table === "sacrament_speakers_youth"
  );
  await Promise.all([
    client.invalidateQueries({ queryKey: meetingKey(meetingId) }),
    ...tables.map((table) => invalidateAdminGrid(client, table)),
    ...(changesAssignments ? [client.invalidateQueries({ queryKey: ["speaker-prayer-history"] })] : []),
  ]);
}
