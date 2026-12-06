"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";

type ActionResult = { success: true } | { error: string };

async function editAnnouncementBlock(
  meetingId: string, action: "add" | "remove" | "reorder", blockId: string,
  args: { p_announcement_id?: string; p_expected?: string[]; p_order?: string[] },
): Promise<ActionResult> {
  const { profile } = await getSessionUser();
  if (!hasFeature(profile, "sacrament_planning")) return { error: "Not authorized." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("edit_sacrament_announcements", {
    p_meeting_id: meetingId, p_action: action, p_block_id: blockId, ...args,
  });
  if (error) return { error: error.message };
  revalidatePath(`/meetings/${meetingId}/planning`);
  revalidatePath(`/meetings/${meetingId}/conducting`);
  return { success: true };
}

export async function pullAnnouncementIntoMeeting(meetingId: string, announcementId: string, blockId: string) {
  return editAnnouncementBlock(meetingId, "add", blockId, { p_announcement_id: announcementId });
}

export async function removeAnnouncementFromMeeting(meetingId: string, announcementId: string, blockId: string) {
  return editAnnouncementBlock(meetingId, "remove", blockId, { p_announcement_id: announcementId });
}

export async function setAnnouncementPullOrder(meetingId: string, blockId: string, ordered: string[], expected: string[]) {
  return editAnnouncementBlock(meetingId, "reorder", blockId, { p_expected: expected, p_order: ordered });
}
