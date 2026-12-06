import { createClient } from "@/lib/supabase/server";
import { getWardName } from "./ward-settings";
import { formatReminderDraft, readReminderMeetings, readMeetingRoleAssignments, readEmailableAttendees } from "./meeting-reminder-read";
import type { MeetingTypeSlug } from "@/lib/types";
import type { ReminderMeetingOption } from "./meeting-reminder-read";

export type { EmailableAttendee } from "./meeting-reminder-read";

export async function getUpcomingReminderMeetings() {
  return readReminderMeetings(await createClient());
}

export async function getMeetingRoleAssignments(meetingId: string, meetingTypeSlug: MeetingTypeSlug) {
  return readMeetingRoleAssignments(await createClient(), meetingId, meetingTypeSlug);
}

export async function getEmailableAttendees(meetingTypeId: string) {
  return readEmailableAttendees(await createClient(), meetingTypeId);
}

export async function buildReminderDraft(meetingTypeSlug: ReminderMeetingOption["meetingTypeSlug"], meetingId: string, meetingLabel: string) {
  const [assignments, wardName] = await Promise.all([getMeetingRoleAssignments(meetingId, meetingTypeSlug), getWardName()]);
  return formatReminderDraft(
    { id: meetingId, meetingTypeSlug, label: meetingLabel },
    assignments, `${wardName} Ward`, process.env.APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://ward-meeting-os.vercel.app",
  );
}
