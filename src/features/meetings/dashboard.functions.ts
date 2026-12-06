import { peopleAdminTools } from "@/src/features/admin/people-admin.shared";
import { meetingTools } from "./meeting-tools";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { ADMIN_TABLES } from "@/lib/admin/registry";
import { readMeetingDirectory } from "@/lib/data/meeting-directory";
import { readNextAgendaSortOrder } from "@/lib/data/agenda-order";
import { allMeetingFeatures, meetingFeature } from "@/lib/data/meeting-features";
import { readVisibleMeetingTypesForUser } from "@/lib/data/meeting-type-permissions";
import { hasAnyFeature, hasFeature, readSessionUser, type Feature } from "@/lib/supabase/session-user";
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
    const canCreate = !search.readonly && hasAnyFeature(profile, allMeetingFeatures("planning"));
    const [directory, inbox] = await Promise.all([
      readMeetingDirectory(supabase, { slugs, past: Boolean(search.past) }),
      canCreate && slugs.some((slug) => slug !== "sacrament-meeting" && canManage(slug))
        ? supabase.from("agenda_items").select("id, title, body, submitted_by_name").is("meeting_id", null).order("created_at")
        : null,
    ]);
    if (inbox?.error) throw new Error("Could not load unassigned agenda items.");
    return {
      status: "ready",
      canCreate,
      canUseMeetingTools: meetingTools.some(({ feature }) => hasFeature(profile, feature)),
      canPlanCallings: hasFeature(profile, "calling_planning"),
      canManageCallings: hasFeature(profile, "callings_roster"),
      canPlanMusic: hasFeature(profile, "sacrament_music"),
      canAccessAdminTables: hasFeature(profile, "meeting_templates_admin") || peopleAdminTools.some(({ feature }) => hasFeature(profile, feature)) || Object.values(ADMIN_TABLES).some(({ requiredFeature }) => hasFeature(profile, requiredFeature as Feature)),
      canAddAnnouncement: hasFeature(profile, "announcement_adding"),
      canManageAnnouncements: hasFeature(profile, "announcement_management"),
      unassigned: inbox?.data ?? [],
      meetings: directory.filter((meeting) => slugs.includes(meeting.meetingType))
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

export const assignDashboardAgenda = createServerFn({ method: "POST" })
  .validator((input: { itemId: string; meetingId: string }) => {
    if (!isMeetingId(input.itemId) || !isMeetingId(input.meetingId)) throw new Error("Invalid agenda assignment.");
    return input;
  })
  .handler(async ({ data: { itemId, meetingId } }) => {
    const access = await readPrivateMeeting(meetingId);
    if (access.status !== "ready" || access.meeting.slug === "sacrament-meeting" || access.meeting.stage === "archived"
      || !hasFeature(access.profile, meetingFeature(access.meeting.slug, "planning"))) {
      return { error: "You can’t assign an agenda item to this meeting." };
    }

    const sortOrder = await readNextAgendaSortOrder(access.supabase, meetingId);
    if (sortOrder === null) return { error: "Could not load the meeting’s agenda order." };
    const { data, error } = await access.supabase.from("agenda_items")
      .update({ meeting_id: meetingId, sort_order: sortOrder })
      .eq("id", itemId).is("meeting_id", null).select("id").maybeSingle();
    return error || !data ? { error: "Could not assign this item. It may already have been assigned." } : { success: true };
  });
