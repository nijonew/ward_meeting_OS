import { cache } from "react";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import { getVisibleMeetingTypesForUser, attendsCollaborativeMeeting } from "@/lib/data/meeting-type-access";
import { getAccessibleClasses, TEACHING_CLASSES, ADULT_TEACHING_CLASSES } from "@/lib/data/teaching-assignments";
import { MEETING_TYPE_LABELS } from "@/lib/types";

export interface NavLink {
  title: string;
  href: string;
}

export interface NavSection {
  title: string;
  links: NavLink[];
}

/**
 * The single source of truth for "which feature categories/tiles does
 * this signed-in account see" -- built 2026-11-05 for the persistent
 * side nav (the user's own request: "adding a menu on the side with
 * the categories and the features associated with those categories
 * from our cleanup"), factored out of `app/page.tsx` rather than
 * duplicated, per this app's own "Single Source of Truth"/"Views
 * Instead of Duplicate Data" design principles (architecture.md) --
 * `app/page.tsx` itself now calls this for its own My meetings/
 * My calling/Admin sections instead of re-deriving the identical
 * gating a second time. **"Youth program" existed as its own section
 * here from 2026-09-09 through 2026-11-14, when it was eliminated** --
 * the user's own request: "eliminate youth program on landing page and
 * menus." Its one link, Youth Activity Planning, moved into "My
 * calling" instead (see that section below). **"Announcements"
 * existed as its own section from 2026-11-05 through 2026-11-15, when
 * it was eliminated the same way** -- the user's own request: "move
 * managing and submitting announcements into 'my calling'." Both of
 * its links moved into "My calling" too.
 *
 * Deliberately does NOT include "This week" -- that section's tiles
 * are either genuinely public (no login at all) or carry per-request
 * state the home page itself still computes fresh (which specific
 * Sacrament Meeting is today's/early-access, the disabled-vs-linked
 * Youth Activities/Lessons tiles for a logged-out visitor) -- there's
 * no single stable link for "today's Sacrament Meeting program," so a
 * persistent nav has nothing stable to point at for that one tile.
 * `components/AppHeader.tsx`'s own small "This week" group (Calendar +
 * public Announcements, always; Youth Activities and both read-only
 * Lessons pages, logged-in only -- the latter two moved here from "My
 * meetings" 2026-11-14, see that section's own comment below) is
 * hand-written separately for exactly this reason, not sourced here.
 *
 * Returns an empty list for a logged-out visitor or an account with
 * none of these features -- callers should render nothing for that
 * case (same as `app/page.tsx` already does for each section today).
 *
 * Wrapped in React's `cache()` (same fix already applied to
 * `getSessionUser`/`getWardName`/`getMeetingById`) -- `AppHeader` calls
 * this on nearly every page already, and the home page now ALSO calls
 * it directly for its own tile grid; without this, that one page would
 * run every underlying query here twice in the same request.
 */
export const getNavSections = cache(async (): Promise<NavSection[]> => {
  const { user, profile } = await getSessionUser();
  if (!user) return [];

  const sections: NavSection[] = [];

  // Resolved concurrently, each passed the personId getSessionUser()
  // already looked up, so neither re-queries `people` by profile_id a
  // second/third time in this request (2026-11-14 performance pass --
  // this function runs on nearly every page via AppHeader).
  const [visibleMeetingTypes, accessibleTeachingClasses] = await Promise.all([
    getVisibleMeetingTypesForUser(user.id, profile?.features, profile?.personId),
    // Calling-based teaching scopes replaced the two blanket features
    // here (migration `104`, 2026-11-14) -- see getAccessibleClasses's
    // own doc comment. "Can teach" now means the resolved class list
    // actually contains at least one class of that kind.
    getAccessibleClasses(user.id, profile?.features, profile?.personId),
  ]);
  // Real meeting-type attendance, not just "some tile shows" --
  // 2026-11-29 bug fix, see attendsCollaborativeMeeting's own doc
  // comment: Sacrament Meeting leaking into `visibleMeetingTypes` via
  // `sacrament_viewing`/`sacrament_planning` used to be enough on its
  // own to unlock Meeting Agenda Items/Submit an Announcement, even
  // though Sacrament Meeting has no agenda-items workflow at all.
  const attendsMeetings = attendsCollaborativeMeeting(visibleMeetingTypes);
  const canTeachYouth = accessibleTeachingClasses.some((c) => (TEACHING_CLASSES as readonly string[]).includes(c));
  const canTeachAdult = accessibleTeachingClasses.some((c) =>
    (ADULT_TEACHING_CLASSES as readonly string[]).includes(c),
  );

  // "My meetings" always shows now, for any signed-in account at all
  // (2026-11-08).
  //
  // **"YM/YW Lessons" and "Elders Quorum / Relief Society Lessons"
  // moved out of here into "This week" instead, 2026-11-14** -- the
  // user's own request, same day "Youth program" was eliminated below:
  // "move the viewable lessons for youth and adults into This Week."
  // Both are still the exact same plain, read-only date/topic/teacher
  // pages (`/ym-yw-lessons`, `/adult-teaching-lessons`), open to any
  // signed-in account with no calling or `youth_class_teachers`
  // assignment needed -- that never changed, only which section lists
  // them. See `components/AppHeader.tsx`'s own `thisWeekSection` (the
  // persistent side nav's hand-written counterpart to this function,
  // since "This week" deliberately isn't sourced here -- see this
  // function's own top comment) and `app/page.tsx`'s Tier 0 for where
  // they live now.
  {
    const links: NavLink[] = visibleMeetingTypes.map((slug) => ({
      title: MEETING_TYPE_LABELS[slug],
      href: `/dashboard?type=${slug}`,
    }));
    if (attendsMeetings) links.push({ title: "Meeting Agenda Items", href: "/submit/agenda-item" });
    // Hidden once the account also holds sacrament_planning, 2026-11-29
    // -- the user's own request, auditing "Public Program Preview
    // (future meetings)": "this tile does not need to show up here for
    // anyone with planning access to sacrament meeting... Can that
    // change be made to eliminate clutter?" A planner already reaches
    // every meeting (any stage, any date) directly through their own
    // Sacrament Meeting tile above -- this early-access preview exists
    // for someone who can't plan but should still see it ahead of the
    // public cutoff, which a planner already is by definition.
    if (hasFeature(profile, "sacrament_program_view") && !hasFeature(profile, "sacrament_planning")) {
      links.push({ title: "Sacrament Meeting Programs", href: "/dashboard?type=sacrament-meeting&readonly=1" });
    }
    // Bug found and fixed 2026-11-29: this used to push unconditionally,
    // so an account with no visible meeting type, no
    // sacrament_program_view, and no attendsMeetings-granted agenda-item
    // tile showed an empty "My meetings" heading with nothing under it
    // -- the user's own report, logged in as a zero-feature beta tester.
    if (links.length > 0) sections.push({ title: "My meetings", links });
  }

  // No longer implied by attendsMeetings, 2026-11-29 -- the user's own
  // words, closing out the viewing/_template audit: "submitting
  // announcements can be its own permission." Attending a real
  // collaborative meeting by calling no longer unlocks Submit an
  // Announcement on its own; `announcement_adding` is the only path
  // now, same as it's always been the only path for someone who
  // doesn't attend any meeting at all.
  const canSubmitAnnouncement = hasFeature(profile, "announcement_adding");
  const canAnnouncementManagement = hasFeature(profile, "announcement_management");

  // "Meeting Agendas" (the one tile here that just re-linked to
  // /dashboard?type=<slug>, already one hop away via "My meetings"
  // above) was removed entirely 2026-11-29 -- see /meeting-planning's
  // own doc comment. `canPlanAnyMeeting` dropped along with it: the
  // remaining six tiles below have nothing to do with planning a
  // specific meeting, so holding only a `<type>_planning` feature no
  // longer earns a spot in this hub on its own.
  const canMeetingSchedule = hasFeature(profile, "meeting_schedule");
  const canMeetingCancellations = hasFeature(profile, "meeting_cancellations");
  const canRotations = hasFeature(profile, "rotations");
  const canSpeakerPrayerHistory = hasFeature(profile, "speaker_prayer_history");
  const canRabnmPlanning = hasFeature(profile, "sacrament_rabnm");
  const canReminderEmail = hasFeature(profile, "meeting_reminder_email");
  // Bug found and fixed 2026-11-29: this OR-chain was missing two of
  // /meeting-planning's own six real tiles (sacrament_rabnm,
  // meeting_reminder_email) -- an account holding only one of those
  // two had no way to ever discover the "Meeting Planning" link here
  // at all, even though the hub page itself would show their tile
  // correctly if they already knew the URL.
  const canMeetingPlanningHub =
    canMeetingSchedule ||
    canMeetingCancellations ||
    canRotations ||
    canSpeakerPrayerHistory ||
    canRabnmPlanning ||
    canReminderEmail;
  const canCallingPlanning = hasFeature(profile, "calling_planning");
  // Hidden once the account also holds sacrament_planning, 2026-11-29
  // -- the user's own request, auditing "Music Planning": "this tile
  // does not need to show up here for anyone with planning access to
  // sacrament meeting... Can that change be made to eliminate
  // clutter?" A planner already manages music directly on their own
  // Planning page's agenda grid -- this standalone tool exists for
  // someone who manages music but can't otherwise plan the meeting.
  const isMusicPlanner = hasFeature(profile, "sacrament_music") && !hasFeature(profile, "sacrament_planning");
  const isYouthLeader = hasFeature(profile, "youth_activity_planning");
  // "My calling," renamed from "Meeting Planning" (2026-11-08, the
  // user's own request) -- also gains YM/YW Teaching Planning
  // (renamed from "Youth Teaching Planning" the same day, 2026-11-08,
  // per the user's own new naming) alongside the Elders Quorum/Relief
  // Society Teaching tile that was already here: both teaching tools'
  // own broader, edit-capable planning view (for whoever actually
  // teaches, or for Bishopric/YW Presidency managing every class) lives
  // here -- genuinely gated by the real planning feature (and, for
  // youth, a real `youth_class_teachers` assignment), unlike the
  // read-only "Lessons" links under "This week" (see AppHeader.tsx),
  // which are open to anyone signed in.
  //
  // **Youth Activity Planning moved in here, and "Youth program" (its
  // own section) eliminated entirely, 2026-11-14** -- the user's own
  // request: "Move Youth Activity planning into My Calling and
  // eliminate youth program on landing page and menus." It's granted
  // by its own feature (`youth_activity_planning`), same as every
  // other link in this section, just like the rest here manages a
  // specific thing by calling rather than attends a meeting by one.
  //
  // **Submit an Announcement / Manage Announcements moved in here too,
  // and "Announcements" (its own section) eliminated entirely,
  // 2026-11-15** -- the user's own request: "lets move managing and
  // submitting announcements into 'my calling' on the landing page and
  // menus," the identical treatment "Youth program" got the day
  // before. Both keep their own existing gates
  // (`canSubmitAnnouncement`/`canAnnouncementManagement`, defined
  // above) unchanged -- only which section lists them moved, not who
  // sees either one.
  if (
    canMeetingPlanningHub ||
    canCallingPlanning ||
    isMusicPlanner ||
    canTeachYouth ||
    canTeachAdult ||
    isYouthLeader ||
    canSubmitAnnouncement ||
    canAnnouncementManagement
  ) {
    const links: NavLink[] = [];
    if (canMeetingPlanningHub) links.push({ title: "Meeting Planning", href: "/meeting-planning" });
    if (canCallingPlanning) links.push({ title: "Calling Planning", href: "/calling-planning" });
    if (isMusicPlanner) links.push({ title: "Sacrament Meeting Music Planning", href: "/music" });
    if (canTeachYouth) links.push({ title: "YM/YW Teaching Planning", href: "/youth-teaching-planning" });
    if (canTeachAdult)
      links.push({ title: "Elders Quorum / Relief Society Teaching Planning", href: "/adult-teaching-planning" });
    if (isYouthLeader) links.push({ title: "Youth Activity Planning", href: "/youth-activity-planning" });
    if (canSubmitAnnouncement) links.push({ title: "Submit an Announcement", href: "/submit/announcement" });
    if (canAnnouncementManagement) links.push({ title: "Manage Announcements", href: "/announcements" });
    sections.push({ title: "My calling", links });
  }

  // "My Reminders," 2026-12-06 -- a standalone section, not folded into
  // "My meetings" (that section is specifically meeting-attendance
  // links) or "My calling" (calling-granted tools) -- Reminders is
  // neither, it's personal to any verified account regardless of
  // whether they attend a meeting or hold a feature-granting calling.
  // Named "My Reminders," not bare "Reminders," to avoid colliding with
  // the existing, unrelated "Meeting Reminder Email" tool already
  // reachable under "My calling" -> Meeting Planning. Shown
  // unconditionally once `profile?.isLinked` -- unlike every other
  // section here, this one needs no feature/calling check at all.
  if (profile?.isLinked) {
    sections.push({ title: "My Reminders", links: [{ title: "My Reminders", href: "/reminders" }] });
  }

  const canTableAdmin =
    hasFeature(profile, "meeting_templates_admin") ||
    hasFeature(profile, "verify_logins") ||
    Array.from(profile?.features ?? []).some((f) => f.startsWith("table_admin_"));
  if (canTableAdmin) {
    sections.push({ title: "Admin", links: [{ title: "Table Admin", href: "/admin" }] });
  }

  return sections;
});
