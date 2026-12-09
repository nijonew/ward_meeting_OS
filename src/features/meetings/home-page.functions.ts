import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { readMeetingDirectory } from "@/lib/data/meeting-directory";
import { attendsCollaborativeMeeting, readVisibleMeetingTypesForUser } from "@/lib/data/meeting-type-permissions";
import { ADULT_TEACHING_CLASSES, TEACHING_CLASSES, readAccessibleClasses } from "@/lib/data/teaching-permissions";
import type { MeetingTypeSlug } from "@/lib/types";
import { meetingTools } from "./meeting-tools";

/** The next real meeting of each given type -- soonest non-cancelled
 *  occurrence preferred, falling back to the soonest cancelled one if
 *  that's all there is, so the "My meetings" tile always lands
 *  somewhere real rather than the dashboard's own filtered list.
 *  `readMeetingDirectory` already returns these ascending by date, so
 *  the first hit per type (in either pass) is always the soonest. */
async function readNextMeetingIdByType(
  supabase: ReturnType<typeof createSessionClient>,
  slugs: MeetingTypeSlug[],
): Promise<Partial<Record<MeetingTypeSlug, string>>> {
  const meetings = await readMeetingDirectory(supabase, { slugs, past: false });
  const soonestOverall: Partial<Record<MeetingTypeSlug, string>> = {};
  const soonestActive: Partial<Record<MeetingTypeSlug, string>> = {};
  for (const meeting of meetings) {
    if (!(meeting.meetingType in soonestOverall)) soonestOverall[meeting.meetingType] = meeting.id;
    if (!meeting.cancelled && !(meeting.meetingType in soonestActive)) soonestActive[meeting.meetingType] = meeting.id;
  }
  return { ...soonestOverall, ...soonestActive };
}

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
  // Each "My meetings" tile goes straight to that type's own next
  // scheduled meeting instead of stopping at the dashboard list
  // (2026-12-09, the user's own request) -- a second, dependent wave
  // since it needs visibleMeetingTypes from the wave above.
  const nextMeetingIdByType = visibleMeetingTypes.length
    ? await readNextMeetingIdByType(supabase, visibleMeetingTypes)
    : {};
  const canTableAdmin =
    hasFeature(profile, "meeting_templates_admin") ||
    hasFeature(profile, "verify_logins") ||
    Array.from(profile?.features ?? []).some((f) => f.startsWith("table_admin_"));
  return {
    programId: (today?.data?.id ?? upcoming?.data?.id ?? null) as string | null,
    programLoadFailed: Boolean(today?.error || upcoming?.error),
    visibleMeetingTypes,
    nextMeetingIdByType,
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
