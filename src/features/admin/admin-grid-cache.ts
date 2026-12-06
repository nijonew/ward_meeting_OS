import type { QueryClient } from "@tanstack/react-query";

export async function invalidateAdminGrid(client: QueryClient, table: string) {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["admin-grid-page", table] }),
    client.invalidateQueries({ queryKey: ["admin-grid", table] }),
  ]);
}

const meetingViews = ["meetings"] as const;
const assignmentHistory = ["speaker-prayer-history"] as const;
const wardBusiness = ["rabnm-planning"] as const;
const affectedViews: Partial<Record<string, readonly (readonly string[])[]>> = {
  ward_settings: [["site-details"], meetingViews, wardBusiness],
  hymnal_songs: [meetingViews],
  bishopric_assignments: [meetingViews, assignmentHistory],
  council_notes: [meetingViews],
  meeting_action_items: [meetingViews],
  meeting_element_notes: [meetingViews],
  meetings: [assignmentHistory],
  sacrament_assignments: [meetingViews, assignmentHistory],
  sacrament_music: [meetingViews],
  sacrament_planning: [meetingViews],
  sacrament_rabnm: [meetingViews, wardBusiness],
  sacrament_speakers_adults: [meetingViews, assignmentHistory],
  sacrament_speakers_youth: [meetingViews, assignmentHistory],
  speaker_prayer_history_import: [assignmentHistory],
  teaching_assignments: [["teaching-schedules"], ["teaching-grid"]],
};

export async function invalidateAdminTableViews(client: QueryClient, table: string) {
  await Promise.all((affectedViews[table] ?? []).map((queryKey) => client.invalidateQueries({ queryKey })));
}
