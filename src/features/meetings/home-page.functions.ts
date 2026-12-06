import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { attendsCollaborativeMeeting, readVisibleMeetingTypesForUser } from "@/lib/data/meeting-type-permissions";
import { meetingTools } from "./meeting-tools";

export const getHomePage = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { dateIso, hour } = getMountainTimeNow();
  const [account, today] = await Promise.all([
    readSessionUser(supabase),
    hour >= 6 ? supabase.from("meetings").select("id, meeting_types!inner(slug)")
      .eq("meeting_types.slug", "sacrament-meeting")
      .eq("date", dateIso).neq("stage", "archived").limit(1).maybeSingle() : null,
  ]);
  const { user, profile } = account;
  const canPreviewProgram = hasFeature(profile, "sacrament_program_view");
  const [visibleMeetingTypes, upcoming] = await Promise.all([
    user ? readVisibleMeetingTypesForUser(supabase, user.id, profile?.features, profile?.personId ?? null) : [],
    !today?.data && !today?.error && canPreviewProgram ? supabase.from("meetings").select("id, meeting_types!inner(slug)")
      .eq("meeting_types.slug", "sacrament-meeting")
      .gte("date", dateIso).eq("cancelled", false).neq("stage", "archived")
      .order("date").limit(1).maybeSingle() : null,
  ]);
  return {
    programId: (today?.data?.id ?? upcoming?.data?.id ?? null) as string | null,
    programLoadFailed: Boolean(today?.error || upcoming?.error),
    visibleMeetingTypes,
    canPreviewProgram,
    submitAgenda: attendsCollaborativeMeeting(visibleMeetingTypes),
    verified: Boolean(profile?.isLinked),
    meetingPlanning: meetingTools.some(({ feature }) => hasFeature(profile, feature)),
    callingPlanning: hasFeature(profile, "calling_planning"),
    musicPlanning: hasFeature(profile, "sacrament_music"),
    submitAnnouncement: hasFeature(profile, "announcement_adding"),
    manageAnnouncements: hasFeature(profile, "announcement_management"),
    youthPlanning: hasFeature(profile, "youth_activity_planning"),
  };
});
