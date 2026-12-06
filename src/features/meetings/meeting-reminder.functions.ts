import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import {
  formatReminderDraft, readEmailableAttendees, readMeetingRoleAssignments, readReminderMeeting, readReminderMeetings,
} from "@/lib/data/meeting-reminder-read";
import { resolveReminderRecipients } from "@/lib/email/reminder-recipients";
import { sendEmail } from "@/lib/email/send-email";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { getSiteDetails } from "@/src/site.functions";
import { createSessionClient } from "@/src/supabase.server";
import { isMeetingId } from "./private-meeting.server";

async function reminderAccess() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return { status: "signed-out" } as const;
  if (!hasFeature(profile, "meeting_reminder_email")) return { status: "forbidden" } as const;
  return { status: "ready", supabase } as const;
}

export const listReminderMeetings = createServerFn({ method: "GET" }).handler(async () => {
  const access = await reminderAccess();
  if (access.status !== "ready") return access;
  return { status: "ready", meetings: await readReminderMeetings(access.supabase) } as const;
});

export const getMeetingReminderDraft = createServerFn({ method: "GET" })
  .validator((id: string) => {
    if (!isMeetingId(id)) throw new Error("Invalid meeting.");
    return id;
  })
  .handler(async ({ data: id }) => {
    const access = await reminderAccess();
    if (access.status !== "ready") return access;
    const meeting = await readReminderMeeting(access.supabase, id);
    if (!meeting) return { status: "unavailable" } as const;
    const [assignments, attendees, { wardName }] = await Promise.all([
      readMeetingRoleAssignments(access.supabase, id, meeting.meetingTypeSlug),
      readEmailableAttendees(access.supabase, meeting.meetingTypeId),
      getSiteDetails(),
    ]);
    const siteUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://ward-meeting-os.vercel.app";
    const draft = formatReminderDraft(meeting, assignments, wardName, siteUrl);
    return {
      status: "ready", ...draft, attendees,
      assignedIds: [...new Set(assignments.flatMap(({ personId }) => personId ? [personId] : []))],
    } as const;
  });

export const sendMeetingReminder = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Invalid email.");
    return form;
  })
  .handler(async ({ data: form }): Promise<{ error?: string; sentCount?: number }> => {
    const access = await reminderAccess();
    if (access.status !== "ready") return { error: "Your account cannot send meeting reminders." };
    const id = form.get("meeting_id");
    const rawSubject = form.get("subject");
    const rawBody = form.get("body");
    const subject = typeof rawSubject === "string" ? rawSubject.trim() : "";
    const body = typeof rawBody === "string" ? rawBody.trim() : "";
    const ids = form.getAll("recipient_id");
    if (!isMeetingId(id)) return { error: "Choose an upcoming meeting." };
    if (!subject || /[\r\n]/.test(subject)) return { error: "Enter a subject on one line." };
    if (!body) return { error: "Enter a message." };
    if (!ids.length || !ids.every(isMeetingId)) return { error: "Select at least one recipient from the list." };

    const meeting = await readReminderMeeting(access.supabase, id);
    if (!meeting) return { error: "This meeting is no longer available for reminders." };
    const attendees = await readEmailableAttendees(access.supabase, meeting.meetingTypeId);
    const bcc = resolveReminderRecipients(ids, attendees);
    if (!bcc) {
      return { error: "A selected recipient is no longer eligible. Reload the meeting and check the recipients." };
    }
    try {
      const sentCount = await sendEmail({ bcc, subject, text: body });
      if (sentCount < bcc.length) {
        return { sentCount, error: `The mail server rejected ${bcc.length - sentCount} of ${bcc.length} recipients.` };
      }
      return { sentCount };
    } catch (error) {
      console.error("Could not send meeting reminder.", error instanceof Error ? error.name : "Unknown error");
      return { error: "Could not send the email. Check the mail configuration and try again." };
    }
  });
