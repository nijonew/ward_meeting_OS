import { createServerFn } from "@tanstack/react-start";
import { hasFeature } from "@/lib/supabase/session-user";
import { isMeetingId, readPrivateMeeting } from "./private-meeting.server";

type AnnouncementEdit =
  | { action: "add" | "remove"; announcementId: string }
  | { action: "reorder"; expected: string[]; order: string[] };

export const changeMeetingAnnouncement = createServerFn({ method: "POST" })
  .validator((input: { meetingId: string; blockId: string; edit: AnnouncementEdit }) => {
    if (!isMeetingId(input?.meetingId) || !isMeetingId(input?.blockId) || !input.edit) throw new Error("Invalid announcement block.");
    const { edit } = input;
    if ((edit.action === "add" || edit.action === "remove") && isMeetingId(edit.announcementId)) return input;
    if (edit.action === "reorder" && Array.isArray(edit.expected) && Array.isArray(edit.order) &&
      edit.expected.every(isMeetingId) && edit.order.every(isMeetingId)) return input;
    throw new Error("Invalid announcement edit.");
  })
  .handler(async ({ data: { meetingId, blockId, edit } }) => {
    const access = await readPrivateMeeting(meetingId);
    if (access.status !== "ready" || access.meeting.slug !== "sacrament-meeting" || access.meeting.stage === "archived" ||
      !hasFeature(access.profile, "sacrament_planning")) return { error: "You can’t edit these announcements." };
    const { error } = await access.supabase.rpc("edit_sacrament_announcements", {
      p_meeting_id: meetingId, p_action: edit.action, p_block_id: blockId,
      ...(edit.action === "reorder" ? { p_expected: edit.expected, p_order: edit.order } : { p_announcement_id: edit.announcementId }),
    });
    return error ? { error: error.message } : {};
  });
