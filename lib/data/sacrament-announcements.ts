import { createClient } from "@/lib/supabase/server";
import { readAnnouncementsByPlannedElement, readPullableAnnouncements } from "./sacrament-announcements-read";

export interface PulledAnnouncement {
  id: string;
  title: string;
  body: string;
  organization: string | null;
  location: string | null;
  start_date: string | null;
  start_time: string | null;
  end_date: string | null;
  end_time: string | null;
  link_url: string | null;
  recurrence: string | null;
  recurrence_day_of_week: number | null;
  recurrence_nth_occurrence: number | null;
  recurrence_day_of_month: number | null;
}

export async function getPullableAnnouncements(meetingId: string) {
  return readPullableAnnouncements(await createClient(), meetingId);
}

export async function getAnnouncementsByPlannedElement(
  meetingId: string, options: { includeArchived?: boolean } = {},
) {
  return readAnnouncementsByPlannedElement(await createClient(), meetingId, options);
}
