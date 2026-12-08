import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { attendsCollaborativeMeeting, readVisibleMeetingTypesForUser } from "@/lib/data/meeting-type-permissions";
import { ADULT_TEACHING_CLASSES, TEACHING_CLASSES, readAccessibleClasses } from "@/lib/data/teaching-permissions";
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
  // Hidden once the account also holds sacrament_planning (matches the
  // pre-migration behavior) -- a planner already reaches every meeting,
  // any stage, any date, through their own Sacrament Meeting tile; this
  // early-access preview exists for someone who can't plan but should
  // still see the program ahead of the public cutoff.
  const canPreviewProgram = hasFeature(profile, "sacrament_program_view") && !hasFeature(profile, "sacrament_planning");
  const [visibleMeetingTypes, upcoming, accessibleTeachingClasses] = await Promise.all([
    user ? readVisibleMeetingTypesForUser(supabase, user.id, profile?.features, profile?.personId ?? null) : [],
    !today?.data && !today?.error && canPreviewProgram ? supabase.from("meetings").select("id, meeting_types!inner(slug)")
      .eq("meeting_types.slug", "sacrament-meeting")
      .gte("date", dateIso).eq("cancelled", false).neq("stage", "archived")
      .order("date").limit(1).maybeSingle() : null,
    user ? readAccessibleClasses(supabase, user.id, profile?.features, profile?.personId ?? null) : [],
  ]);
  const canTableAdmin =
    hasFeature(profile, "meeting_templates_admin") ||
    hasFeature(profile, "verify_logins") ||
    Array.from(profile?.features ?? []).some((f) => f.startsWith("table_admin_"));
  return {
    programId: (today?.data?.id ?? upcoming?.data?.id ?? null) as string | null,
    programLoadFailed: Boolean(today?.error || upcoming?.error),
    visibleMeetingTypes,
    canPreviewProgram,
    submitAgenda: attendsCollaborativeMeeting(visibleMeetingTypes),
    verified: Boolean(profile?.isLinked),
    meetingPlanning: meetingTools.some(({ feature }) => hasFeature(profile, feature)),
    callingPlanning: hasFeature(profile, "calling_planning"),
    // Hidden once the account also holds sacrament_planning -- a
    // planner already manages music directly on their own Planning
    // page's agenda grid; this standalone tool is for someone who
    // manages music but can't otherwise plan the meeting.
    musicPlanning: hasFeature(profile, "sacrament_music") && !hasFeature(profile, "sacrament_planning"),
    canTeachYouth: accessibleTeachingClasses.some((c) => (TEACHING_CLASSES as readonly string[]).includes(c)),
    canTeachAdult: accessibleTeachingClasses.some((c) => (ADULT_TEACHING_CLASSES as readonly string[]).includes(c)),
    submitAnnouncement: hasFeature(profile, "announcement_adding"),
    manageAnnouncements: hasFeature(profile, "announcement_management"),
    youthPlanning: hasFeature(profile, "youth_activity_planning"),
    canTableAdmin,
  };
});
