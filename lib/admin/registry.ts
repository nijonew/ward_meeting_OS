import type { AdminTableConfig } from "./types";
import {
  ASSIGNMENT_ROLES,
  BISHOPRIC_ASSIGNMENT_ROLES,
  MUSIC_TYPES,
  RABNM_TYPES,
  SPECIAL_FORMATS,
  SPEAKER_SLOTS_ADULT,
  SPEAKER_SLOTS_YOUTH,
  slotLabel,
} from "@/lib/data/sacrament-constants";
import { YOUTH_ACTIVITY_GROUPS, YOUTH_DEVELOPMENT_CATEGORIES } from "@/lib/data/youth-activity-constants";
import { CALLING_TITLE_PREFIXES } from "@/lib/data/callings";
import { TEACHING_CLASS_OPTIONS, ALL_TEACHING_CLASS_OPTIONS } from "@/lib/data/teaching-assignments";
import { sweepPastAnnouncements } from "@/lib/data/announcements";
import {
  ANNOUNCEMENT_ORGANIZATIONS,
  ANNOUNCEMENT_TYPES,
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_WHERE,
  ANNOUNCEMENT_RECURRENCE_TYPES,
  WEEKDAY_NAMES,
  NTH_OCCURRENCE_NAMES,
} from "@/lib/data/announcement-constants";
import { REMINDER_RECURRENCE_TYPES, LEAD_TIME_UNITS } from "@/lib/data/reminder-constants";

/** ANNOUNCEMENT_AUDIENCES/ANNOUNCEMENT_WHERE are plain string lists (the
 *  submit form's checkbox groups use the same string as both the
 *  checkbox's value and its visible label) -- Table Admin's AdminOption
 *  shape wants an explicit {value, label} pair, same convention as
 *  every other options list in this registry. */
const ANNOUNCEMENT_AUDIENCE_OPTIONS = ANNOUNCEMENT_AUDIENCES.map((v) => ({ value: v, label: v }));
const ANNOUNCEMENT_WHERE_OPTIONS = ANNOUNCEMENT_WHERE.map((v) => ({ value: v, label: v }));
const WEEKDAY_OPTIONS = WEEKDAY_NAMES.map((d, i) => ({ value: String(i), label: d }));
const NTH_OCCURRENCE_OPTIONS = NTH_OCCURRENCE_NAMES.map((n, i) => ({ value: String(i + 1), label: n }));

/** Fields whose choices can be edited via the "Dropdown Option Lists"
 *  admin table below (admin_select_options) instead of code. Kept as an
 *  explicit list -- rather than free text on that table's field_key
 *  column -- so a typo there can't silently produce an empty dropdown
 *  somewhere else in the app. */
const OPTION_FIELD_KEYS = [
  { value: "calling_planning.calling_status", label: "Calling Planning → Calling Status" },
  { value: "calling_planning.release_status", label: "Calling Planning → Release Status" },
];

const PUBLISH_STATUSES = [
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
];

const SONGBOOKS = [
  { value: "hymns_for_home_and_church", label: "Hymns for Home and Church" },
  { value: "hymns_1985", label: "Hymns of The Church of Jesus Christ of Latter-day Saints" },
  { value: "childrens_songbook", label: "Children's Songbook" },
];

const SPEAKER_SLOT_OPTIONS_ADULT = SPEAKER_SLOTS_ADULT.map((s) => ({ value: s, label: slotLabel(s) }));
const SPEAKER_SLOT_OPTIONS_YOUTH = SPEAKER_SLOTS_YOUTH.map((s) => ({ value: s, label: slotLabel(s) }));

/**
 * "Pending" removed entirely, 2026-11-08 (the user's own words: "let's
 * eliminate the pending state in all places. That assumes someone will
 * gate it forward. That isn't going to happen regularly."). Neither
 * real submission path (`submitAnnouncement`/`submitAgendaItem`, both
 * in `app/submit/actions.ts`) has ever created a "pending" row --
 * both have always published immediately -- so this only ever existed
 * as a manually-settable value in this Status dropdown, with nothing
 * in the app that ever moved a row back out of it. A real row was
 * found stuck there in production; migration 102 flips any row still
 * sitting at `pending` in either table to `published` now that the
 * option itself is gone from both grids.
 */
const SUBMISSION_STATUSES = [
  { value: "published", label: "Published" },
  { value: "archived", label: "Archived" },
];

const FEEDBACK_TYPES = [
  { value: "bug", label: "Bug / Fix" },
  { value: "suggestion", label: "Suggestion / Upgrade" },
];

const FEEDBACK_STATUSES = [
  { value: "new", label: "New" },
  { value: "approved", label: "Approved" },
  { value: "declined", label: "Declined" },
  { value: "in_progress", label: "In Progress" },
  { value: "done", label: "Done" },
];

/**
 * meetingTypeSlug narrows the Meeting calendar picker to just that
 * type's dates -- pass none for tables that can reference any meeting
 * type (agenda_items, announcements, council_notes, meeting_action_items,
 * meeting_element_notes are all genuinely cross-type, per their own
 * data-layer comments). Whenever a slug IS given, the picker also lets
 * you pick a future date with no meeting yet -- it gets created (with
 * rotations applied) at save time -- since knowing the type is exactly
 * what's needed to create one; there'd be no safe type to use for the
 * unscoped columns.
 */
const MEETING_FK = (meetingTypeSlug?: string) => ({
  table: "meetings",
  valueColumn: "id",
  labelColumn: "date",
  meetingTypeSlug,
  createIfMissing: Boolean(meetingTypeSlug),
});
const PERSON_FK = { table: "people", valueColumn: "id", labelColumn: "name" };

/**
 * One entry per table exposed under /admin. Only tables listed here show
 * up at all; only the columns listed for a table are readable/writable.
 *
 * Deliberately excluded, by decision (not just pending):
 * - calling_planning: has its own purpose-built flat-grid editor at
 *   /calling-planning (one row per calling change, across every
 *   calling -- CallingPlanningGridForm, status/person pickers, push-to-
 *   -meeting) -- a second, different editor for the same data would just
 *   be a duplicate-entry hazard.
 * - bishopric_minutes: PROJECT_CONTEXT.md flags this table's free-text
 *   fields as a known duplicate-entry hazard with the dynamic planning
 *   view -- stays out until that's consolidated, so this grid doesn't
 *   become a third place to edit the same data.
 * - meeting_element_types, meeting_templates, meeting_type_members,
 *   meeting_type_templates, meeting_types: the catalog that drives the
 *   dynamic planning view's rendering. meeting_templates now has its own
 *   purpose-built editor at /admin/meeting-templates instead (reorder +
 *   slot-count UI, keyed by meeting type + format); the rest stay
 *   admin-only via direct Supabase access rather than the generic grid,
 *   since a bad row here can
 *   break that page for an entire meeting type, not just create bad data.
 * - meeting_schedule_rules: already has a dedicated editor at
 *   /meeting-schedule with Edit/Copy -- no need to duplicate it here.
 * - rotations, rotation_members: /rotations already manages membership
 *   and ordering with the correct sort_order/next_index bookkeeping
 *   (see app/rotations/actions.ts) -- a raw grid edit to sort_order
 *   here could desync next_index from what member is actually "next."
 * - sacrament_rabnm_people: pure join table with a composite key
 *   (rabnm_id, person_id), no surrogate id column -- the generic editor
 *   assumes every table has an `id` primary key, so this one needs
 *   composite-key support that doesn't exist yet.
 *
 * Columns deliberately left off tables that ARE included:
 * - meetings.stage: the template/planning/review/ready/live/archived
 *   lifecycle controls what the public program page shows -- edit it
 *   through the meeting's own pages, not here.
 * - meetings.agenda_share_token: an unguessable-link secret. Exposing
 *   or hand-editing it in a grid defeats the point of it being one.
 */
export const ADMIN_TABLES: Record<string, AdminTableConfig> = {
  ward_settings: {
    table: "ward_settings",
    label: "Ward Settings",
    description:
      "The ward's own display name, shown as \"<name> Ward\" in the header on every page. Keep exactly one row -- there's nowhere else this is defined, and deleting it (or adding a second row) leaves the header showing a generic fallback.",
    requiredFeature: "table_admin_ward_settings",
    columns: [{ column: "ward_name", label: "Ward Name", type: "text", required: true }],
  },

  admin_select_options: {
    table: "admin_select_options",
    label: "Dropdown Option Lists",
    description:
      "Manage the choices shown in other tables' status dropdowns (currently Calling Planning's Calling Status and Release Status). Deleting every row for a Field Key falls back to that field's built-in default list rather than showing no choices at all.",
    requiredFeature: "table_admin_admin_select_options",
    orderBy: { column: "field_key", ascending: true },
    columns: [
      { column: "field_key", label: "Field Key", type: "select", required: true, options: OPTION_FIELD_KEYS },
      { column: "value", label: "Value (stored)", type: "text", required: true },
      { column: "label", label: "Label (shown)", type: "text", required: true },
      { column: "sort_order", label: "Sort Order", type: "number" },
    ],
  },

  hymnal_songs: {
    table: "hymnal_songs",
    label: "Music Reference",
    description:
      "Reference list of hymn/song numbers and titles across the three current music collections -- for looking things up while entering Sacrament Meeting Music, not tied to any specific meeting.",
    requiredFeature: "table_admin_hymnal_songs",
    orderBy: { column: "songbook", ascending: true },
    columns: [
      { column: "songbook", label: "Songbook", type: "select", required: true, options: SONGBOOKS },
      // Text, not number: several entries share a base number with a
      // lettered suffix (e.g. "20a"/"20b" are two different songs).
      { column: "number", label: "Number", type: "text", required: true },
      { column: "title", label: "Title", type: "text", required: true },
      // The song's own official page, used by the public Sacrament
      // Meeting program to hyperlink hymn titles -- migration 101.
      { column: "url", label: "Link", type: "text" },
    ],
  },

  agenda_items: {
    table: "agenda_items",
    label: "Agenda Items",
    description:
      "Submitted agenda items for bishopric/council meetings. The /submit/agenda-item form (login + calling-gated) sets Meeting and Status itself (published by default, straight onto that meeting's agenda) -- this grid is mainly for fixing a mistake or adding one directly.",
    requiredFeature: "table_admin_agenda_items",
    orderBy: { column: "created_at", ascending: false },
    columns: [
      { column: "title", label: "Title", type: "text", required: true },
      { column: "body", label: "Body", type: "long_text", required: true },
      { column: "submitted_by_name", label: "Submitted By", type: "text", required: true },
      { column: "submitted_by_email", label: "Email", type: "text" },
      { column: "time_needed", label: "Time Needed", type: "text" },
      { column: "status", label: "Status", type: "select", required: true, options: SUBMISSION_STATUSES },
      { column: "meeting_id", label: "Meeting", type: "foreign_key", foreignKey: MEETING_FK() },
    ],
  },

  announcements: {
    table: "announcements",
    label: "Announcements",
    description:
      "Submitted announcements -- published to the public /announcements/public page by default; set Status to Archived to exclude one, or let it auto-archive once its own date range ends. Organization/Type offer the same options as the submit form plus an Other override; Audience/Where Announced are the submit form's own checkbox questions, as a checkbox-in-dropdown here too.",
    requiredFeature: "table_admin_announcements",
    sweepBeforeRead: sweepPastAnnouncements,
    orderBy: { column: "created_at", ascending: false },
    columns: [
      // wrap: true (2026-10-13, the user's own request: "a large
      // enough field... when wrapped I can see all of the
      // information... same with the announcement table") on every
      // plain-text column here that regularly holds more than a few
      // words -- short, fixed-shape fields (Submitted By, Email,
      // Status) are left as plain single-line inputs, same as before.
      { column: "title", label: "Title", type: "text", required: true, wrap: true },
      { column: "body", label: "Body", type: "long_text", required: true },
      // "image" (migration 099, 2026-11-01, the user's own request:
      // "scope and build this [image attachments] along with a
      // calendar view") -- a flyer/photo attached from the public
      // submit form itself; same display-only-thumbnail behavior as
      // feedback.image_url (see types.ts's own doc comment on this
      // column type). The Storage object is deleted automatically
      // once this announcement archives (sweepPastAnnouncements,
      // lib/data/announcements.ts) -- the user's own follow-up
      // question, prompted by this project running on Supabase's free
      // 1 GB Storage plan: "can they auto delete when the
      // announcement is archived to help with storage limits?"
      { column: "image_url", label: "Image", type: "image" },
      // select_with_other/multi_select, 2026-10-18 (the user's own
      // request: "the same options in the submit announcements page
      // [...] available via dropdown or checkbox in dropdown on the
      // manage announcements page") -- same option lists the real
      // submit form itself uses (AnnouncementForm.tsx), see types.ts's
      // own doc comment on both column types for how each preserves an
      // existing "Other"/free-text answer instead of stranding it.
      { column: "organization", label: "Organization", type: "select_with_other", options: [...ANNOUNCEMENT_ORGANIZATIONS] },
      { column: "announcement_type", label: "Type", type: "select_with_other", options: [...ANNOUNCEMENT_TYPES] },
      { column: "audience", label: "Audience", type: "multi_select", options: ANNOUNCEMENT_AUDIENCE_OPTIONS },
      { column: "where_announced", label: "Where Announced", type: "multi_select", options: ANNOUNCEMENT_WHERE_OPTIONS },
      { column: "start_date", label: "Start Date", type: "date" },
      { column: "start_time", label: "Start Time", type: "time" },
      { column: "end_date", label: "End Date", type: "date" },
      { column: "end_time", label: "End Time", type: "time" },
      // Recurrence (migration 083, 2026-10-25) -- blank/unset means a
      // one-time item, the unchanged default. Set primarily from the
      // submit form's own RecurrenceFields picker; exposed here too as
      // the raw-data fallback for a correction.
      { column: "recurrence", label: "Recurrence", type: "select", options: [...ANNOUNCEMENT_RECURRENCE_TYPES] },
      { column: "recurrence_day_of_week", label: "Recurs On (Weekday)", type: "select", options: WEEKDAY_OPTIONS },
      { column: "recurrence_nth_occurrence", label: "Recurs On (Nth, Monthly)", type: "select", options: NTH_OCCURRENCE_OPTIONS },
      { column: "recurrence_day_of_month", label: "Recurs On (Day of Month)", type: "text" },
      { column: "location", label: "Location", type: "text", wrap: true },
      { column: "link_url", label: "Link", type: "text", wrap: true },
      { column: "submitted_by_name", label: "Submitted By", type: "text", required: true },
      { column: "submitted_by_email", label: "Email", type: "text" },
      { column: "status", label: "Status", type: "select", required: true, options: SUBMISSION_STATUSES },
      { column: "meeting_id", label: "Meeting", type: "foreign_key", foreignKey: MEETING_FK() },
    ],
  },

  bishopric_assignments: {
    table: "bishopric_assignments",
    label: "Bishopric Meeting Assignment Rotation",
    requiredFeature: "table_admin_bishopric_assignments",
    columns: [
      { column: "meeting_id", label: "Meeting", type: "foreign_key", required: true, foreignKey: MEETING_FK("bishopric-meeting") },
      { column: "role", label: "Role", type: "select", required: true, options: [...BISHOPRIC_ASSIGNMENT_ROLES] },
      { column: "assigned_to_id", label: "Assigned To", type: "foreign_key", foreignKey: PERSON_FK },
    ],
  },

  building_assignment_rotation: {
    table: "building_assignment_rotation",
    label: "Building Assignment Rotation",
    description:
      "Singleton settings row -- which calendar month the assignment with the lowest Sort Order below (Building Assignment Rotation Members) is in effect for. Every other month, past or future, cycles through that same ordered list from there, repeating indefinitely. Keep exactly one row.",
    requiredFeature: "table_admin_building_assignment_rotation",
    columns: [{ column: "anchor_month", label: "Anchor Month", type: "date", required: true }],
  },

  building_assignment_rotation_members: {
    table: "building_assignment_rotation_members",
    label: "Building Assignment Rotation Members",
    description:
      "A whole-ward building-care duty (Building Security, Building Cleaning, Snow Removal), rotating monthly in a cycle shared with the other wards that also use this building -- not a ward organization's turn. Add, remove, or reorder (via Sort Order) freely. See the Building Assignment Rotation table above for which real month the lowest Sort Order lines up with. Read into the \"Building Assignment Reminder\" agenda element on Bishopric Meeting, Ward Council, and Youth Council.",
    requiredFeature: "table_admin_building_assignment_rotation",
    orderBy: { column: "sort_order", ascending: true },
    columns: [
      { column: "assignment_name", label: "Assignment", type: "text", required: true },
      { column: "sort_order", label: "Sort Order", type: "number" },
    ],
  },

  callings: {
    table: "callings",
    label: "Callings",
    description:
      "\"Requires Self Handoff\" restricts reassigning this one calling (to a different real person, not vacating it) to whoever currently holds it -- used for Bishop succession, but works for any calling you flag this way. Which features this calling actually grants is set on the separate \"Calling Features\" table below, not here (2026-10-04) -- a calling can grant many features at once, which didn't fit as individual columns once the real feature list grew past a handful. Current Holder is one row at a time here -- for everyday assignment, use /admin/person-callings instead (pick a person, check every calling they hold at once). If the same calling is held by more than one person, add a second row with the same name here rather than sharing one row -- current_holder_id is always single-valued per row. \"Title Prefix\" governs every OTHER meeting type's own read-only Archived view; \"Sacrament Announcement Title\" (2026-11-29) is a second, independent column read only by Sacrament Meeting's Conducting script and public program -- leave it blank to keep inheriting Title Prefix there too, or set it explicitly (including to \"Brother/Sister\", to force plain-name treatment) once that specific calling has been reviewed for Sacrament Meeting.",
    requiredFeature: "table_admin_callings",
    orderBy: { column: "sort_order", ascending: true },
    columns: [
      { column: "name", label: "Name", type: "text", required: true },
      { column: "title_prefix", label: "Title Prefix", type: "select", options: [...CALLING_TITLE_PREFIXES] },
      {
        column: "sacrament_announcement_title",
        label: "Sacrament Announcement Title",
        type: "select",
        options: [...CALLING_TITLE_PREFIXES],
      },
      { column: "current_holder_id", label: "Current Holder", type: "foreign_key", foreignKey: PERSON_FK },
      { column: "sort_order", label: "Sort Order", type: "number" },
      { column: "active", label: "Active", type: "boolean" },
      { column: "requires_self_handoff", label: "Requires Self Handoff", type: "boolean" },
    ],
  },

  calling_features: {
    table: "calling_features",
    label: "Calling Features",
    description:
      "Which feature(s) each calling grants to whoever currently holds it -- one row per (calling, feature) pair. A calling with no rows here grants nothing. Use the dedicated \"Calling Features\" tool (linked from Other Admin Tools below) instead for everyday assignment -- a checklist per calling, not one row at a time; this raw grid is a fallback for troubleshooting or a bulk fix.",
    requiredFeature: "table_admin_callings",
    columns: [
      { column: "calling_id", label: "Calling", type: "foreign_key", required: true, foreignKey: { table: "callings", valueColumn: "id", labelColumn: "name" } },
      { column: "feature_key", label: "Feature", type: "foreign_key", required: true, foreignKey: { table: "features", valueColumn: "key", labelColumn: "label" } },
    ],
  },

  reminders: {
    table: "reminders",
    label: "Reminders",
    description:
      "Personal and calling reminders (one-time or recurring) -- the bespoke /reminders page, gated on ownership or the calling's current holder, is the real everyday way to add/edit/archive one. This raw grid is a fallback for troubleshooting or a bulk fix.",
    requiredFeature: "table_admin_reminders",
    orderBy: { column: "created_at", ascending: false },
    columns: [
      { column: "title", label: "Title", type: "text", required: true },
      { column: "body", label: "Body", type: "long_text" },
      {
        column: "scope",
        label: "Scope",
        type: "select",
        required: true,
        options: [
          { value: "personal", label: "Personal" },
          { value: "calling", label: "Calling" },
        ],
      },
      { column: "person_id", label: "Person (Personal)", type: "foreign_key", foreignKey: PERSON_FK },
      {
        column: "calling_id",
        label: "Calling",
        type: "foreign_key",
        foreignKey: { table: "callings", valueColumn: "id", labelColumn: "name" },
      },
      { column: "created_by_person_id", label: "Created By", type: "foreign_key", foreignKey: PERSON_FK },
      { column: "is_recurring", label: "Recurring", type: "boolean" },
      { column: "due_date", label: "Due Date (one-time)", type: "date" },
      { column: "start_date", label: "Start Date", type: "date", required: true },
      { column: "expiration_date", label: "Expiration Date", type: "date" },
      { column: "recurrence_type", label: "Recurrence Type", type: "select", options: [...REMINDER_RECURRENCE_TYPES] },
      { column: "recurrence_interval_weeks", label: "Every N Weeks", type: "number" },
      { column: "recurrence_days_of_week", label: "Days of Week (0-6, comma-joined)", type: "text" },
      { column: "recurrence_nth_occurrence", label: "Nth Occurrence", type: "number" },
      { column: "recurrence_day_of_week", label: "Day of Week (0-6)", type: "number" },
      { column: "recurrence_day_of_month", label: "Day of Month", type: "number" },
      { column: "recurrence_month", label: "Month (1-12)", type: "number" },
      { column: "lead_time_value", label: "Lead Time Value", type: "number" },
      { column: "lead_time_unit", label: "Lead Time Unit", type: "select", options: [...LEAD_TIME_UNITS] },
      {
        column: "status",
        label: "Status",
        type: "select",
        required: true,
        options: [
          { value: "active", label: "Active" },
          { value: "archived", label: "Archived" },
        ],
      },
    ],
  },

  council_notes: {
    table: "council_notes",
    label: "Council Notes",
    requiredFeature: "table_admin_council_notes",
    columns: [
      { column: "meeting_id", label: "Meeting", type: "foreign_key", required: true, foreignKey: MEETING_FK() },
      { column: "notes", label: "Notes", type: "long_text" },
      { column: "next_meeting_date", label: "Next Meeting Date", type: "date" },
    ],
  },

  feedback: {
    table: "feedback",
    label: "Feedback",
    description:
      "Suggestions and bug reports submitted from the persistent feedback widget. Bug/Fix reports are priorities as soon as they're filed; a Suggestion needs Status set to Approved before it's fair game to build.",
    requiredFeature: "table_admin_feedback",
    orderBy: { column: "created_at", ascending: false },
    columns: [
      { column: "type", label: "Type", type: "select", required: true, options: FEEDBACK_TYPES },
      { column: "body", label: "Body", type: "long_text", required: true },
      { column: "image_url", label: "Screenshot", type: "image" },
      { column: "page_path", label: "Page", type: "text" },
      { column: "submitted_by_name", label: "Submitted By", type: "text" },
      { column: "submitted_by_email", label: "Email", type: "text" },
      { column: "status", label: "Status", type: "select", required: true, options: FEEDBACK_STATUSES },
    ],
  },

  speaker_prayer_history_import: {
    table: "speaker_prayer_history_import",
    label: "Speaker & Prayer History (Import)",
    description:
      "Raw-data fallback for troubleshooting or a bulk fix -- for everyday use, use /speaker-prayer-history's own add-entry form instead. Holds the one-time bulk import of the ward's pre-app speaker/prayer history (migration 079) plus anything logged by hand there afterward -- not tied to any real meeting, read alongside archived-meeting data by getSpeakerPrayerHistory().",
    requiredFeature: "table_admin_speaker_prayer_history_import",
    orderBy: { column: "occurred_on", ascending: false },
    columns: [
      { column: "person_id", label: "Person", type: "foreign_key", required: true, foreignKey: PERSON_FK },
      {
        column: "role",
        label: "Role",
        type: "select",
        required: true,
        options: [
          { value: "speaker", label: "Speaker" },
          { value: "prayer", label: "Prayer" },
        ],
      },
      { column: "occurred_on", label: "Date", type: "date", required: true },
      { column: "notes", label: "Notes", type: "text" },
      { column: "source", label: "Source", type: "text" },
    ],
  },

  meeting_action_items: {
    table: "meeting_action_items",
    label: "Meeting Action Items",
    requiredFeature: "table_admin_meeting_action_items",
    orderBy: { column: "created_at", ascending: false },
    columns: [
      { column: "meeting_id", label: "Meeting", type: "foreign_key", required: true, foreignKey: MEETING_FK() },
      { column: "description", label: "Description", type: "text", required: true },
      { column: "assigned_to_id", label: "Assigned To", type: "foreign_key", foreignKey: PERSON_FK },
      { column: "due_date", label: "Due Date", type: "date" },
      { column: "completed", label: "Completed", type: "boolean" },
    ],
  },

  meeting_element_notes: {
    table: "meeting_element_notes",
    label: "Meeting Element Notes",
    description:
      "Free-text for planning-view elements with no table of their own -- e.g. Spiritual Thought and Handbook Training notes on the Bishopric Meeting side (element_key identifies which one). Most tables here have an obvious use; this one is closer to a catch-all, so it's normal not to need it often.",
    requiredFeature: "table_admin_meeting_element_notes",
    columns: [
      { column: "meeting_id", label: "Meeting", type: "foreign_key", required: true, foreignKey: MEETING_FK() },
      { column: "element_key", label: "Element Key", type: "text", required: true },
      { column: "person_id", label: "Person", type: "foreign_key", foreignKey: PERSON_FK },
      { column: "text_value", label: "Text", type: "long_text" },
    ],
  },

  meetings: {
    table: "meetings",
    label: "Meetings",
    description:
      "Edit meeting metadata. Stage and the agenda share link are managed by the app, not editable here. Prefer /meetings/new or /meeting-schedule to create new meetings so rotations get assigned automatically -- a row added here skips that.",
    requiredFeature: "table_admin_meetings",
    orderBy: { column: "date", ascending: false },
    columns: [
      { column: "meeting_type_id", label: "Meeting Type", type: "foreign_key", required: true, foreignKey: { table: "meeting_types", valueColumn: "id", labelColumn: "name" } },
      { column: "date", label: "Date", type: "date", required: true },
      { column: "time_of_day", label: "Time", type: "time" },
      { column: "duration_minutes", label: "Duration (min)", type: "number" },
    ],
  },

  people: {
    table: "people",
    label: "People",
    description:
      "Added as needed -- names only, no bulk import and no email/age/other details copied in from a church source. Age Group is a checkbox (checked = Youth, unchecked = Adult) rather than a three-way dropdown -- the rare \"Child\" row this column can still hold isn't settable from here; it shows unchecked like Adult does, and stays whatever it already is unless the checkbox is actually clicked. Login Account just shows whether one's linked -- link or change it at /admin/verify-logins instead, which confirms identity rather than offering a bare list of accounts. Calling is also read-only here -- assign/reassign callings for a person at /admin/person-callings instead, or edit who holds one calling at a time via /callings or Table Admin's own Callings grid. Attendance Status, Active, and Notes still exist on this table -- active still controls assignment-picker visibility -- but aren't editable from this grid anymore (2026-10-03, the user's own request); edit them directly in Supabase if ever needed. Delete here archives instead of truly deleting (2026-10-30) -- it clears the person's calling assignment(s) and login link and moves them off this list; see Admin -> Archived People to restore one, or delete one permanently.",
    requiredFeature: "table_admin_people",
    orderBy: { column: "name", ascending: true },
    archivedColumn: "archived_at",
    archiveRpc: "archive_person",
    columns: [
      { column: "name", label: "Name", type: "text", required: true },
      {
        column: "gender",
        label: "Gender",
        type: "select",
        toggleButtons: true,
        options: [
          { value: "male", label: "Male" },
          { value: "female", label: "Female" },
        ],
      },
      {
        column: "age_group",
        label: "Age Group",
        type: "boolean",
        booleanAsText: { trueValue: "youth", falseValue: "adult", checkboxLabel: "Youth" },
      },
      {
        column: "calling",
        label: "Calling",
        type: "reverse_lookup",
        reverseLookup: { table: "callings", foreignKeyColumn: "current_holder_id", labelColumn: "name" },
      },
      {
        column: "profile_id",
        label: "Login Account",
        type: "presence_indicator",
        presenceIndicator: { trueLabel: "Has a login", falseLabel: "No login" },
      },
    ],
  },

  sacrament_assignments: {
    table: "sacrament_assignments",
    label: "Sacrament Meeting Rotations",
    description:
      "Raw-data fallback for troubleshooting or a bulk fix -- for everyday assigning, use the applied-assignment grid at /rotations or that meeting's own Planning view instead.",
    requiredFeature: "table_admin_sacrament_assignments",
    columns: [
      { column: "meeting_id", label: "Meeting", type: "foreign_key", required: true, foreignKey: MEETING_FK("sacrament-meeting") },
      { column: "role", label: "Role", type: "select", required: true, options: [...ASSIGNMENT_ROLES] },
      { column: "assigned_to_id", label: "Assigned To", type: "foreign_key", foreignKey: PERSON_FK },
    ],
  },

  sacrament_music: {
    table: "sacrament_music",
    label: "Sacrament Meeting Music",
    description:
      "Raw-data fallback for troubleshooting or a bulk fix -- for everyday planning, use that meeting's own Planning view instead. submitted_by is left out -- it's attribution for whoever (bishopric/music planner) entered the item, not something to reassign. status is left out too: every entry is now treated as approved the moment it's entered (see the live Music planning view), so there's nothing left to toggle here.",
    requiredFeature: "table_admin_sacrament_music",
    columns: [
      { column: "meeting_id", label: "Meeting", type: "foreign_key", required: true, foreignKey: MEETING_FK("sacrament-meeting") },
      { column: "type", label: "Type", type: "select", required: true, options: [...MUSIC_TYPES] },
      { column: "slot", label: "Slot", type: "text" },
      { column: "hymn_number", label: "Hymn #", type: "text" },
      { column: "piece_name", label: "Piece Name", type: "text" },
      { column: "individual_id", label: "Individual", type: "foreign_key", foreignKey: PERSON_FK },
      { column: "group_name", label: "Group Name", type: "text" },
      { column: "accompanist_id", label: "Accompanist", type: "foreign_key", foreignKey: PERSON_FK },
    ],
  },

  sacrament_planning: {
    table: "sacrament_planning",
    label: "Sacrament Meeting Planning",
    description:
      "Raw-data fallback for troubleshooting or a bulk fix -- for everyday planning, use that meeting's own Planning view instead. Pick any upcoming Sunday, even one with no meeting yet -- it's created automatically when you save. Special Format actually changes which elements appear on that meeting's own planning view (its starting agenda is seeded from the matching default template at /admin/meeting-templates) -- changing it here after the fact doesn't re-seed elements already on the meeting.",
    requiredFeature: "table_admin_sacrament_planning",
    columns: [
      { column: "meeting_id", label: "Meeting", type: "foreign_key", required: true, foreignKey: MEETING_FK("sacrament-meeting") },
      { column: "special_format", label: "Special Format", type: "select", required: true, options: [...SPECIAL_FORMATS] },
      { column: "ward_business", label: "Ward Business", type: "long_text" },
      { column: "stake_business", label: "Stake Business", type: "long_text" },
      { column: "visiting_authorities", label: "Visiting Authorities", type: "long_text" },
      { column: "recognitions", label: "Recognitions", type: "long_text" },
      { column: "hidden_notes", label: "Hidden Notes", type: "long_text" },
    ],
  },

  sacrament_rabnm: {
    table: "sacrament_rabnm",
    label: "Recognitions / Advancements / Baptisms / New Members",
    description:
      "Raw-data fallback for troubleshooting or a bulk fix -- for everyday use, add these from that meeting's own Planning view instead (Callings/Releases pull from Calling Planning; Recognitions/Advancements/Baptisms/New Members/Baby Blessings pull from the Recognitions & Advancements Planning pool at /rabnm-planning). Which person(s) are attached lives in a separate join table this grid can't reach yet (see registry.ts comment on sacrament_rabnm_people) -- add/edit those from the meeting's own planning page instead, which also restricts adding/removing entries to whoever holds the sacrament_rabnm feature.",
    requiredFeature: "table_admin_sacrament_rabnm",
    columns: [
      { column: "meeting_id", label: "Meeting", type: "foreign_key", required: true, foreignKey: MEETING_FK("sacrament-meeting") },
      { column: "type", label: "Type", type: "select", required: true, options: [...RABNM_TYPES] },
      { column: "calling_id", label: "Calling", type: "foreign_key", foreignKey: { table: "callings", valueColumn: "id", labelColumn: "name" } },
      { column: "detail", label: "Detail", type: "text" },
      { column: "event_date", label: "Event Date", type: "date" },
      { column: "baby_name", label: "Baby's Name", type: "text" },
    ],
  },

  // "Recognitions & Advancements Planning" (sacrament_rabnm_planning)
  // removed from this registry outright, 2026-11-08 (the user's own
  // explicit request -- not the table right above this comment,
  // sacrament_rabnm, which they confirmed should stay). /rabnm-planning
  // is now the only way to manage this pool; see that page's own doc
  // comment. The underlying table and the table_admin_sacrament_rabnm_planning
  // feature are both left untouched -- this is a pure removal of one
  // registry entry, not a schema or feature-catalog change.

  sacrament_speakers_adults: {
    table: "sacrament_speakers_adults",
    label: "Sacrament Meeting Speakers (Adult)",
    description:
      "Raw-data fallback for troubleshooting or a bulk fix -- for everyday planning, use that meeting's own Planning view instead. Doubles as speaker history once a meeting is archived -- /speaker-prayer-history's \"who's due\" view only counts a Confirmed row here from an archived meeting, so editing a future meeting's speakers here doesn't affect who's counted as recently having a turn.",
    requiredFeature: "table_admin_sacrament_speakers_adults",
    orderBy: { column: "slot", ascending: true },
    columns: [
      { column: "meeting_id", label: "Meeting", type: "foreign_key", required: true, foreignKey: MEETING_FK("sacrament-meeting") },
      { column: "slot", label: "Slot", type: "select", required: true, options: SPEAKER_SLOT_OPTIONS_ADULT },
      { column: "speaker_id", label: "Speaker", type: "foreign_key", foreignKey: PERSON_FK },
      { column: "guest_speaker_name", label: "Guest Speaker Name", type: "text" },
      { column: "topic", label: "Topic", type: "text" },
      { column: "duration", label: "Duration", type: "text" },
      { column: "confirmed", label: "Confirmed", type: "boolean" },
    ],
  },

  sacrament_speakers_youth: {
    table: "sacrament_speakers_youth",
    label: "Sacrament Meeting Speakers (Youth)",
    description:
      "Raw-data fallback for troubleshooting or a bulk fix -- for everyday planning, use that meeting's own Planning view instead. Doubles as speaker history once a meeting is archived -- /speaker-prayer-history's \"who's due\" view only counts a Confirmed row here from an archived meeting, so editing a future meeting's speakers here doesn't affect who's counted as recently having a turn.",
    requiredFeature: "table_admin_sacrament_speakers_youth",
    orderBy: { column: "slot", ascending: true },
    columns: [
      { column: "meeting_id", label: "Meeting", type: "foreign_key", required: true, foreignKey: MEETING_FK("sacrament-meeting") },
      { column: "slot", label: "Slot", type: "select", required: true, options: SPEAKER_SLOT_OPTIONS_YOUTH },
      { column: "speaker_id", label: "Speaker", type: "foreign_key", foreignKey: PERSON_FK },
      { column: "guest_speaker_name", label: "Guest Speaker Name", type: "text" },
      { column: "topic", label: "Topic", type: "text" },
      { column: "duration", label: "Duration", type: "text" },
      { column: "confirmed", label: "Confirmed", type: "boolean" },
    ],
  },

  ward_events: {
    table: "ward_events",
    label: "Ward Events",
    requiredFeature: "table_admin_ward_events",
    orderBy: { column: "event_date", ascending: true },
    columns: [
      { column: "event_date", label: "Date", type: "date", required: true },
      { column: "event_time", label: "Time", type: "time" },
      { column: "title", label: "Title", type: "text", required: true },
      { column: "location", label: "Location", type: "text" },
      { column: "notes", label: "Notes", type: "long_text" },
      { column: "status", label: "Status", type: "select", required: true, options: PUBLISH_STATUSES },
    ],
  },

  youth_activities: {
    table: "youth_activities",
    label: "Youth Activities",
    description:
      "For a combined week, Group is the attendee scope (Combined YM/Combined YW/Combined YM/YW -- everyone in that scope attends) and Planning Group is which single class is on rotation to plan it -- editing Planning Group here is how to override the automatic rotation for one week without disturbing it going forward. Confirmed/Cancelled are independent of Status (which only controls public visibility).",
    requiredFeature: "table_admin_youth_activities",
    orderBy: { column: "activity_date", ascending: true },
    columns: [
      { column: "activity_date", label: "Date", type: "date", required: true },
      { column: "activity_time", label: "Time", type: "time" },
      { column: "title", label: "Title", type: "text", required: true },
      { column: "group_name", label: "Group", type: "select", required: true, options: YOUTH_ACTIVITY_GROUPS },
      {
        column: "planning_group",
        label: "Planning Group",
        type: "select",
        options: YOUTH_ACTIVITY_GROUPS,
      },
      { column: "location", label: "Location", type: "text" },
      { column: "development_category", label: "Development Category", type: "select", options: YOUTH_DEVELOPMENT_CATEGORIES },
      { column: "youth_lead", label: "Youth Lead", type: "text" },
      { column: "advisor_lead", label: "Advisor Lead", type: "text" },
      { column: "notes", label: "Notes", type: "long_text" },
      { column: "status", label: "Status", type: "select", required: true, options: PUBLISH_STATUSES },
      { column: "confirmed", label: "Confirmed", type: "boolean" },
      { column: "cancelled", label: "Cancelled", type: "boolean" },
      { column: "cancellation_note", label: "Cancellation Note", type: "text" },
    ],
  },

  youth_class_teachers: {
    table: "youth_class_teachers",
    label: "Youth Class Teachers",
    description:
      "A narrower, per-person exception alongside the calling-based scopes in Calling Features' own 'Teaching Schedules' category (migration 104) -- grant a specific person access to a specific class here only when it's an exception to what their calling already grants (e.g. a one-off substitute teacher). For the normal case of letting a whole calling manage a class (or every class, or every YW/YM class), use Calling Features instead -- it's additive with rows here, not a replacement for them. Viewing itself needs no row here at all -- YM/YW Lessons is open to anyone signed in.",
    requiredFeature: "table_admin_youth_class_teachers",
    orderBy: { column: "created_at", ascending: false },
    columns: [
      { column: "person_id", label: "Person", type: "foreign_key", required: true, foreignKey: PERSON_FK },
      { column: "class_name", label: "Class", type: "select", required: true, options: TEACHING_CLASS_OPTIONS },
    ],
  },

  teaching_assignments: {
    table: "teaching_assignments",
    label: "Teaching Assignments",
    description:
      "Raw-data fallback for troubleshooting or a bulk fix -- use YM/YW Teaching Planning or Elders Quorum / Relief Society Teaching Planning for everyday editing (or the read-only YM/YW Lessons / Elders Quorum / Relief Society Lessons pages, open to anyone signed in, for viewing). One row per (Sunday, class) actually filled in; a class with nothing entered yet simply has no row here.",
    requiredFeature: "table_admin_teaching_assignments",
    orderBy: { column: "class_date", ascending: true },
    columns: [
      { column: "class_date", label: "Sunday", type: "date", required: true },
      { column: "class_name", label: "Class", type: "select", required: true, options: ALL_TEACHING_CLASS_OPTIONS },
      { column: "teacher_name", label: "Teacher", type: "text" },
      { column: "topic", label: "Topic", type: "text" },
      { column: "cancelled", label: "Cancelled", type: "boolean" },
      { column: "cancellation_note", label: "Cancellation Note", type: "text" },
      { column: "notes", label: "Notes", type: "text" },
    ],
  },
};

export function getAdminTableConfig(table: string): AdminTableConfig | null {
  return ADMIN_TABLES[table] ?? null;
}
