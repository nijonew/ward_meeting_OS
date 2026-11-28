/**
 * Option lists lifted directly from Heritage Ward's real announcement
 * form (pasted by the user 2026-09-05, after the linked Google Form
 * 401'd on every fetch attempt -- see PROJECT_CONTEXT.md). Organization
 * and Type are the form's radio (single-select) questions -- each has a
 * real "Other" option with a free-text override. Audience and Where
 * Announced are the form's checkbox (multi-select) questions -- no
 * "Other" on either, per the pasted form.
 */

export const ANNOUNCEMENT_ORGANIZATIONS = [
  // First Presidency/Area Presidency added 2026-11-14, the user's own
  // request -- a single-select (radio) field with its own "Other"
  // fallback, unlike Where Announced, so there's no fixed-order/
  // prefix-matching constraint to worry about placing these; put
  // above Stake to match the real organizational hierarchy.
  { value: "First Presidency", label: "First Presidency" },
  { value: "Area Presidency", label: "Area Presidency" },
  { value: "Stake", label: "Stake" },
  { value: "Bishopric", label: "Bishopric" },
  { value: "Relief Society", label: "Relief Society" },
  { value: "Elders Quorum", label: "Elders Quorum" },
  { value: "Youth - YW", label: "Youth - YW" },
  { value: "Youth - YM", label: "Youth - YM" },
  { value: "Sunday School", label: "Sunday School" },
  { value: "Primary", label: "Primary" },
  { value: "Ward Council", label: "Ward Council" },
  { value: "Ward Mission", label: "Ward Mission" },
] as const;

export const ANNOUNCEMENT_AUDIENCES = [
  "Whole Ward",
  "All Adults",
  "All Youth",
  "Deacons",
  "Teachers",
  "Priests",
  "Young Women 12-13",
  "Young Women 14-15",
  "Young Women 16-18",
  "Relief Society",
  "Elders Quorum",
  "Sunday School",
  "Primary Children",
  "Single Adults 18-35",
  "Single Adults 36-45",
  "Single Adults 46+",
] as const;

export const ANNOUNCEMENT_WHERE = [
  "Sacrament Meeting",
  "Bishopric Meeting",
  "Ward Council Meeting",
  "Youth Council Meeting",
  "Relief Society Class",
  "Elders Quorum Class",
  "Sunday School - Gospel Doctrine Class",
  "All YM",
  "All YW",
  "Deacons",
  "Teachers",
  "Priests",
  "Young Women 12-13",
  "Young Women 14-15",
  "Young Women 16-18",
  "Primary Sharing Time",
  "Ward Communications (Printed, Weekly Email, Social Media, etc.)",
  // Added at the end, 2026-11-14 (the user's own request: "I would
  // like to have the calendar as an option when entering an
  // announcement and where it should be announced... I want to
  // control if an announcement is seen on the calendar based on the
  // calendar check box") -- see CALENDAR_ANNOUNCEMENT_LABEL/
  // getCalendarItems (lib/data/calendar.ts) for what checking it
  // actually does. Appended rather than inserted anywhere else in the
  // list, same "never reorder, only ever add at the end" rule this
  // fixed-order, prefix-matched list already needed for every value
  // before it -- an existing saved where_announced string's own order
  // can't be disturbed.
  "Calendar",
] as const;

/**
 * "Sacrament Meeting" (added 2026-10-25, migration 083) works
 * differently from the other three `MEETING_TYPE_ANNOUNCEMENT_LABEL`
 * entries above -- those are a live read of `where_announced` with no
 * pull/consume step; Sacrament Meeting still uses the existing
 * explicit-pull `sacrament_announcement_pulls` table, just populated
 * automatically now instead of by hand. See
 * `autoPullSacramentAnnouncements` (lib/data/sacrament-announcements.ts).
 */
export const SACRAMENT_MEETING_ANNOUNCEMENT_LABEL = "Sacrament Meeting";

/**
 * A recurring announcement's cadence (migration 083) -- `start_date`/
 * `end_date` stay the series' own first/last occurrence date (end
 * nullable = ongoing), `start_time`/`end_time` stay each occurrence's
 * own time; these three values just describe which days within that
 * window the series actually falls on, for a human-readable phrase
 * ("Daily," "Weekly on Sundays," "Monthly on the 2nd Tuesday," "Monthly
 * on the 15th") instead of a date range that reads like one continuous
 * event. `null`/unset means a one-time item -- the existing behavior,
 * completely unchanged.
 *
 * **Gained "Daily," 2026-11-28** (the user's own request) -- no
 * day-of-week/day-of-month sub-field needed, unlike the other three:
 * `RecurrenceFields.tsx` only renders extra fields for a recurrence
 * value one of its own conditions matches, so "daily" simply shows
 * none, same as this list driving its own `<select>`'s options with no
 * other change needed there.
 */
export const ANNOUNCEMENT_RECURRENCE_TYPES = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly_nth_weekday", label: "Monthly (same weekday, e.g. \"2nd Tuesday\")" },
  { value: "monthly_date", label: "Monthly (same date, e.g. \"the 15th\")" },
] as const;

export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const WEEKDAY_PLURAL_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"] as const;
export const NTH_OCCURRENCE_NAMES = ["1st", "2nd", "3rd", "4th", "5th"] as const;

/**
 * **"Ongoing Event" removed, "Single Event" relabeled "Event(s)",
 * 2026-11-28** -- the user's own call, after confirming the two had
 * become genuinely confusing once real recurrence existed (migration
 * 083): "Ongoing Event" had no effect of its own on calendar display
 * at all (it was always just this descriptive label, never read by
 * any calendar logic), while the separate recurrence toggle was the
 * one thing that actually made something repeat -- so "Ongoing Event"
 * only ever looked like it did something. "Event(s)" is meant to be
 * the one category covering any kind of event now, whether it happens
 * once or (via recurrence) repeats.
 *
 * `value` is deliberately left as `"Single Event"`, only `label`
 * changed -- every already-submitted announcement with this option
 * picked has that literal string stored in `announcement_type`;
 * keeping the value stable means those rows keep matching this same
 * option cleanly (showing the new label) instead of falling back to
 * an "Other: Single Event" display the moment the value changed too.
 * An already-stored `"Ongoing Event"` row isn't lost either -- same
 * fallback (`RadioSelectWithOther`'s own `defaultValue` handling,
 * `AnnouncementForm.tsx`; Table Admin's `select_with_other` column
 * type) shows it as "Other: Ongoing Event," preserving the original
 * text rather than silently reassigning it to a different category.
 */
export const ANNOUNCEMENT_TYPES = [
  { value: "Single Event", label: "Event(s) (scheduled meeting, activity, long-term class, etc.)" },
  { value: "Future - For Planning", label: "Future - For planning" },
  { value: "Action", label: "Action (e.g., “Sign up for ___,” “Bring __ on ___day”)" },
  { value: "General Information", label: "General information (meeting room/time changes, etc.)" },
  { value: "Assignments", label: "Assignments (rotations, duties, etc.)" },
  { value: "Lesson", label: "Lesson" },
] as const;

/** Both the form's single-select questions offer a free-text "Other". */
export const OTHER_VALUE = "Other";

export const MULTI_SELECT_SEPARATOR = ", ";

/**
 * Parses a comma-joined multi-select value (Audience, Where Announced)
 * back into the individual checked options, in order -- the shared
 * version of the ordered-prefix-matching logic `AdminTableEditor.tsx`'s
 * own `parseMultiSelectValue` and (until this extraction, 2026-11-14)
 * `lib/data/meeting-review.ts`'s own private `whereAnnouncedIncludes`
 * each separately implemented. Needed because one real option's own
 * label contains the separator itself ("Ward Communications (Printed,
 * Weekly Email, Social Media, etc.)"), so a naive `.split(", ")` would
 * fracture it -- walking `allValues` in its own fixed order and peeling
 * matches off the front of `raw` instead only works for a value that
 * was actually saved through a real checkbox list in that same order,
 * which is true for every value in this table (nothing else writes to
 * either column).
 */
export function parseMultiSelectValue(raw: string | null | undefined, allValues: readonly string[]): string[] {
  if (!raw) return [];
  const found: string[] = [];
  let remaining = raw;
  for (const value of allValues) {
    if (remaining === value) {
      found.push(value);
      return found;
    }
    if (remaining.startsWith(`${value}${MULTI_SELECT_SEPARATOR}`)) {
      found.push(value);
      remaining = remaining.slice(value.length + MULTI_SELECT_SEPARATOR.length);
    }
  }
  return found;
}

/**
 * The "Calendar" checkbox's own label, within `ANNOUNCEMENT_WHERE` --
 * checking it on the submit/edit form is what makes an announcement
 * show up on `/calendar` at all (see `getCalendarItems`,
 * lib/data/calendar.ts). Unlike every other value in that list, this
 * one isn't a literal meeting/class/channel name to announce it to --
 * it's a display destination within this app itself -- but it lives on
 * the same field since "where should this be seen" is the same real
 * question either way, and the user's own request was explicit that
 * it belongs there: "the calendar as an option when entering an
 * announcement and where it should be announced."
 */
export const CALENDAR_ANNOUNCEMENT_LABEL = "Calendar";

/**
 * Which `ANNOUNCEMENT_WHERE` label corresponds to each collaborative
 * meeting type's own Review section (2026-10-19) -- an announcement
 * shows up there automatically whenever this label is checked in its
 * own "Where should this be announced?" field, with no separate
 * pull/consume step. Sacrament Meeting is deliberately not here -- its
 * own Announcements block uses a completely different, explicit-pull
 * mechanism (see lib/data/sacrament-announcements.ts).
 */
export const MEETING_TYPE_ANNOUNCEMENT_LABEL: Record<"bishopric-meeting" | "ward-council" | "youth-council", string> = {
  "bishopric-meeting": "Bishopric Meeting",
  "ward-council": "Ward Council Meeting",
  "youth-council": "Youth Council Meeting",
};
