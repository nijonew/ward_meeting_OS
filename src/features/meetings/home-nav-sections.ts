import { MEETING_TYPE_LABELS, type MeetingTypeSlug } from "@/lib/types";

export interface NavLink {
  title: string;
  to: string;
  search?: Record<string, unknown>;
  params?: Record<string, unknown>;
}

export interface NavSection {
  title: string;
  links: NavLink[];
}

/** The subset of `getHomePage()`'s return value this needs -- kept as
 *  its own interface (rather than importing that function's return
 *  type directly) so this stays a pure, server-free module importable
 *  from a Client Component (NavDrawer) with no risk of dragging in
 *  anything that reads cookies/the database. */
export interface HomeNavigationData {
  visibleMeetingTypes: MeetingTypeSlug[];
  nextMeetingIdByType: Partial<Record<MeetingTypeSlug, string>>;
  canPreviewProgram: boolean;
  submitAgenda: boolean;
  meetingPlanning: boolean;
  callingPlanning: boolean;
  musicPlanning: boolean;
  canTeachYouth: boolean;
  canTeachAdult: boolean;
  youthPlanning: boolean;
  submitAnnouncement: boolean;
  manageAnnouncements: boolean;
  verified: boolean;
  canTableAdmin: boolean;
}

/**
 * "My meetings" / "My calling" / "My Reminders" / "Admin" -- the same
 * grouping the pre-migration app's `getNavSections()` built, now a
 * pure function over whatever `getHomePage()` already computed, so the
 * home page and the persistent nav drawer can't drift apart on who
 * sees what. Deliberately does not include "This week" -- that tier is
 * either genuinely public or carries per-request state (today's
 * specific Sacrament Meeting) that only the home page itself resolves.
 */
export function buildNavSections(data: HomeNavigationData): NavSection[] {
  const sections: NavSection[] = [];

  {
    // Straight to that type's own next scheduled meeting, not the
    // dashboard list -- 2026-12-09, the user's own request ("no need
    // to stop at the Sacrament Meeting Planning Dashboard"). Falls back
    // to the dashboard's filtered list only when no meeting of that
    // type exists yet at all (rare -- meetings auto-generate ~8 weeks
    // ahead).
    const links: NavLink[] = data.visibleMeetingTypes.map((type) => {
      const nextId = data.nextMeetingIdByType[type];
      return nextId
        ? { title: MEETING_TYPE_LABELS[type], to: "/meetings/$id", params: { id: nextId } }
        : { title: MEETING_TYPE_LABELS[type], to: "/dashboard", search: { type, readonly: undefined, past: undefined } };
    });
    if (data.submitAgenda) links.push({ title: "Meeting Agenda Items", to: "/submit/agenda-item" });
    if (data.canPreviewProgram) {
      links.push({
        title: "Sacrament Meeting Programs",
        to: "/dashboard",
        search: { type: "sacrament-meeting", readonly: 1, past: undefined },
      });
    }
    if (links.length > 0) sections.push({ title: "My meetings", links });
  }

  {
    const links: NavLink[] = [];
    if (data.meetingPlanning) links.push({ title: "Meeting Planning", to: "/meeting-planning" });
    if (data.callingPlanning) links.push({ title: "Calling Planning", to: "/calling-planning", search: { calling: undefined } });
    if (data.musicPlanning) links.push({ title: "Sacrament Meeting Music Planning", to: "/music" });
    if (data.canTeachYouth) links.push({ title: "YM/YW Teaching Planning", to: "/youth-teaching-planning" });
    if (data.canTeachAdult) links.push({ title: "Elders Quorum / Relief Society Teaching Planning", to: "/adult-teaching-planning" });
    if (data.youthPlanning) links.push({ title: "Youth Activity Planning", to: "/youth-activity-planning" });
    if (data.submitAnnouncement) links.push({ title: "Submit an Announcement", to: "/submit/announcement" });
    if (data.manageAnnouncements) links.push({ title: "Manage Announcements", to: "/announcements" });
    if (links.length > 0) sections.push({ title: "My calling", links });
  }

  if (data.verified) {
    sections.push({ title: "My Reminders", links: [{ title: "My Reminders", to: "/reminders" }] });
  }

  if (data.canTableAdmin) {
    sections.push({ title: "Admin", links: [{ title: "Table Admin", to: "/admin" }] });
  }

  return sections;
}
