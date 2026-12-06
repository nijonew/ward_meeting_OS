import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { readMeetingDirectory } from "@/lib/data/meeting-directory";
import { meetingFeature } from "@/lib/data/meeting-features";
import { readVisibleMeetingTypesForUser } from "@/lib/data/meeting-type-permissions";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { MEETING_TYPE_LABELS, type MeetingTypeSlug } from "@/lib/types";
import { createSessionClient } from "@/src/supabase.server";
import { isMeetingId, readPrivateMeeting } from "./private-meeting.server";

export function dashboardSearch(search: Record<string, unknown>) {
  const type = typeof search.type === "string" && Object.hasOwn(MEETING_TYPE_LABELS, search.type)
    ? search.type as MeetingTypeSlug : undefined;
  const flag = (value: unknown) => value === 1 || value === "1" ? 1 as const : undefined;
  return { type, readonly: flag(search.readonly), past: flag(search.past) };
}

export const getMeetingDashboard = createServerFn({ method: "GET" })
  .validator(dashboardSearch)
  .handler(async ({ data: search }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const supabase = createSessionClient();
    const { user, profile } = await readSessionUser(supabase);
    if (!user) return { status: "signed-out" } as const;

    const visible = await readVisibleMeetingTypesForUser(supabase, user.id, profile?.features, profile?.personId);
    const slugs = visible.filter((slug) => !search.type || slug === search.type);
    const canManage = (slug: MeetingTypeSlug) => !search.readonly && hasFeature(profile, meetingFeature(slug, "planning"));
    const meetings = await readMeetingDirectory(supabase, { slugs, past: Boolean(search.past) });
    return {
      status: "ready",
      meetings: meetings.filter((meeting) => slugs.includes(meeting.meetingType))
        .filter((meeting) => meeting.stage !== "template" || canManage(meeting.meetingType))
        .map((meeting) => ({ ...meeting, canManage: canManage(meeting.meetingType) })),
    } as const;
  });

export type MeetingDashboardUpdate =
  | { id: string; action: "cancel"; reason: string }
  | { id: string; action: "restore" | "delete" };

export const updateDashboardMeeting = createServerFn({ method: "POST" })
  .validator((input: MeetingDashboardUpdate) => {
    if (!isMeetingId(input.id)) throw new Error("Invalid meeting.");
    if (input.action === "cancel" && typeof input.reason === "string") return { ...input, reason: input.reason.trim() };
    if (input.action === "restore" || input.action === "delete") return input;
    throw new Error("Invalid meeting update.");
  })
  .handler(async ({ data: input }) => {
    const access = await readPrivateMeeting(input.id);
    if (access.status !== "ready" || !hasFeature(access.profile, meetingFeature(access.meeting.slug, "planning"))) {
      return { error: "You can’t manage this meeting." };
    }
    if (input.action === "delete") {
      const { error } = await access.supabase.rpc("delete_meeting_cascade", { p_meeting_id: input.id });
      return error ? { error: "Could not delete the meeting." } : { success: true };
    }
    if (access.meeting.stage === "archived") return { error: "This meeting has been archived." };

    const { data, error } = await access.supabase.from("meetings").update({
      cancelled: input.action === "cancel",
      cancellation_note: input.action === "cancel" ? input.reason || null : null,
    }).eq("id", input.id).neq("stage", "archived").select("id").maybeSingle();
    return error || !data ? { error: "Could not update the meeting." } : { success: true };
  });
