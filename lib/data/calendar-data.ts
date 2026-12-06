import type { SupabaseClient } from "@supabase/supabase-js";
import type { WardEventRow } from "./ward-events";
import type { YouthActivityRow } from "./youth-activities";
import { announcementOccurrenceDates, type RecurrenceFields } from "./announcement-schedule";
import { ANNOUNCEMENT_WHERE, CALENDAR_ANNOUNCEMENT_LABEL, parseMultiSelectValue } from "./announcement-constants";
import { ACTIVITY_CLASSES, classesForCombinedGroup } from "./class-activities-shared";
import { readAccessibleClasses, TEACHING_CLASSES } from "./teaching-permissions";
import { hasFeature, type SessionProfile } from "@/lib/supabase/session-user";
import { readVisibleMeetingTypesForUser } from "./meeting-type-permissions";
import { MEETING_TYPE_LABELS, type MeetingTypeSlug } from "@/lib/types";

export type CalendarYouthActivity = Pick<YouthActivityRow,
  "activity_date" | "activity_time" | "title" | "group_name" | "location" | "cancelled" | "cancellation_note">;

export type CalendarItemKind = "sacrament" | "ward" | "announcement" | "youth" | "meeting";

export interface CalendarItem {
  /** ISO date, "yyyy-mm-dd" -- which day cell this item lands in. */
  date: string;
  time: string | null;
  title: string;
  kind: CalendarItemKind;
  /** A short second line under the title -- a location, or a
   *  recurrence phrase. Sacrament Meeting's own cancellation reason
   *  is folded directly into `title` instead (see getCalendarItems'
   *  own comment), not carried here. */
  note: string | null;
  meetingLink: { id: string; view: "public" | "member" } | null;
}

interface SacramentMeetingRow {
  id: string;
  date: string;
  cancellation_note: string | null;
}

/**
 * Only a CANCELLED Sacrament Meeting row -- any date, any stage -- a
 * direct, lean query rather than going through `lib/data/meetings.ts`'s
 * full `Meeting` shape/`mapMeetingRow`, since the calendar only ever
 * needs these three columns.
 *
 * **Narrowed to cancelled-only, 2026-11-04** (the user's own request:
 * "on the calendar, only show sacrament meeting if it is cancelled") --
 * a direct reversal of the "show every one, cancelled included"
 * decision from minutes earlier the same day. Every ward holds a
 * Sacrament Meeting every single week, so showing one on every Sunday
 * regardless of status was mostly just noise; a CANCELLED one is the
 * actual exception worth calling out on a calendar. `.eq("cancelled",
 * true)` is applied right in the query, not filtered in JS after the
 * fact, since there's no reason left to fetch the ordinary rows at
 * all.
 */
async function getCancelledSacramentMeetings(supabase: SupabaseClient, start: string, end: string): Promise<SacramentMeetingRow[]> {
  const { data, error } = await supabase
    .from("meetings")
    .select("id, date, cancellation_note, meeting_types!inner(slug)")
    .eq("meeting_types.slug", "sacrament-meeting")
    .eq("cancelled", true)
    .gte("date", start)
    .lte("date", end);
  if (error) throw new Error("Could not load Sacrament Meeting cancellations.");
  return (data ?? []) as unknown as SacramentMeetingRow[];
}

/**
 * The public Ward Calendar View's own data (2026-11-01, reworked the
 * same day per the user's own follow-up):
 *
 * - **Sacrament Meeting -- cancelled only, 2026-11-04** -- originally
 *   every one, cancelled included (2026-11-01: "include all sacrament
 *   meetings including those that are cancelled"), narrowed the same
 *   way minutes later this same day per the user's own follow-up:
 *   "only show sacrament meeting if it is cancelled." Every ward holds
 *   one every single week, so showing it on every Sunday regardless of
 *   status was mostly noise -- a cancelled one is the real exception
 *   worth a calendar line. `getCancelledSacramentMeetings` filters to
 *   `cancelled = true` right in the query. Still links to
 *   `/meetings/[id]/public`, same as before -- that page already
 *   shows its own "cancelled for `<reason>`" message rather than
 *   erroring.
 *
 *   Shows its own reason inline, not struck through (the user's own
 *   original request: "rather than striking out items that are
 *   cancelled can we add '(No Sacrament Meeting due to...)' after the
 *   name of the meeting and then include the reason for
 *   cancellation?") -- `title` is "Sacrament Meeting (No Sacrament
 *   Meeting due to `<reason>`)", composed here rather than in the
 *   page's own render layer, so the calendar page doesn't need any
 *   cancelled-specific styling at all. Falls back to "(No Sacrament
 *   Meeting)" with no reason clause for the rare case of a
 *   cancellation recorded with no note.
 *
 * - **Youth Activities, verified only, 2026-11-04/2026-11-25** --
 *   removed entirely on 2026-11-01 ("lets hold off on including the
 *   youth activities for now"), then re-added with a login gate the
 *   user's own words asked for directly: "I would like for the
 *   calendar to not show youth activities unless someone is logged
 *   in. If someone is logged in I want those shown." **Tightened from
 *   plain sign-in to `profile?.isLinked` (verified) on 2026-11-25** --
 *   a reported gap: a signed-up-but-not-yet-verified account saw this
 *   same data (including unpublished rows -- `getYouthActivities()`
 *   has no status filter of its own) the instant they confirmed their
 *   email, before an admin ever linked them to a person. See
 *   `buildYouthActivityItems`'s own comment for how each one is titled
 *   and how a ward-wide cancellation collapses.
 * - **Ward Events**: `getWardEvents()`, unfiltered -- the same call
 *   `/events` already makes with no login gate; RLS already limits
 *   an anonymous visitor to `status = 'published'` rows (see that
 *   function's own comment).
 * - **Announcements**: `getPublishedAnnouncements()`, the same list
 *   `/announcements/public` shows -- **but only the ones with
 *   "Calendar" checked in their own "Where should this be announced?"
 *   field, 2026-11-14** (the user's own request: "I want to control
 *   if an announcement is seen on the calendar based on the calendar
 *   check box"). Before this, every published announcement with a
 *   date showed up here unconditionally -- a real behavior change:
 *   since "Calendar" is a brand-new `ANNOUNCEMENT_WHERE` option
 *   (`lib/data/announcement-constants.ts`), no announcement saved
 *   before this shipped has it checked yet, so nothing shows here
 *   until it's re-saved with the box checked (via the edit form, see
 *   `app/announcements/[id]/edit/page.tsx`, or Manage Announcements'
 *   own grid). A one-time item places one item on its own `start_date`,
 *   same as always. **A recurring one expands into a real item on
 *   every date it actually falls on, 2026-11-04** (the user's own
 *   report: "events that recur are not showing up for each occurrence
 *   in the calendar" -- the original version showed it once, on the
 *   series' own start date only, same shape as the public Announcements
 *   LIST page's own single row -- fine there, since that page already
 *   states the cadence in words ("Weekly on Sundays..."), but wrong for
 *   a day-by-day grid, where a recurring item needs a dot on every day
 *   it happens). `announcementOccurrenceDates`
 *   (`lib/data/announcements.ts`) computes those real dates, bounded to
 *   `[rangeStartIso, rangeEndIso]` -- the caller's own currently-
 *   displayed month grid -- since an ongoing series (`end_date` left
 *   null on purpose) has no real upper bound to expand against
 *   otherwise.
 * - **"My meetings," added 2026-11-05** -- Bishopric Meeting/Ward
 *   Council/Youth Council occurrences this signed-in account is
 *   either invited to by calling, or (Youth Council specifically)
 *   leads the youth program regardless of calling. See
 *   `resolvePersonalMeetingTypes`'s own comment for the two paths and
 *   `buildPersonalMeetingItems` for how a cancelled one renders. A
 *   logged-out, or logged-in-but-unverified, account gets none -- same
 *   `isVerified` gating as Youth Activities (2026-11-25); in practice
 *   this was already effectively empty for an unverified account even
 *   before that fix (no calling means no resolved meeting types
 *   either way), but the query itself no longer runs at all now.
 */
/**
 * "Can we put the group name in front of the activity title? And if
 * the activity is cancelled for all youth can we just put 'Youth
 * Activities Cancelled due to (reason)' rather than a line for each
 * group?" (the user's own request, 2026-11-04).
 *
 * Groups the raw rows by date first, since the "all youth" check needs
 * to see every row for a day at once, not one row at a time:
 * - Expands each row's own `group_name` to the real class(es) it
 *   actually covers (`classesForCombinedGroup` -- a Combined pseudo-
 *   group covers several classes in one row; an individual class
 *   covers only itself) and unions every CANCELLED row's own coverage
 *   into one set for the day.
 * - If that set covers every one of the 6 real classes
 *   (`ACTIVITY_CLASSES`) -- whether that took one shared Combined row
 *   cancelled outright, or several individual/partial rows adding up
 *   to the same thing -- the whole day collapses into one item,
 *   "Youth Activities Cancelled due to `<reason>`" (every distinct
 *   reason among those rows, joined, for the rare case two different
 *   cancellations together add up to "everyone"), replacing every
 *   per-row line for that date.
 * - Otherwise, each row renders on its own line, titled
 *   "`<group_name>`: `<title>`" -- a cancelled one keeps the existing
 *   "(Cancelled due to `<reason>`)" suffix, since cancellation isn't
 *   total for this date and still needs a day-of-week-sized line here
 *   rather than this function's own collapsed summary.
 *
 * **Plain "TBD" placeholders DO show here, reversed 2026-11-05** --
 * this function originally excluded an un-cancelled "TBD" row
 * entirely (2026-11-04), on the theory that it was just noise on a
 * shared calendar. The user's own direct correction, the next day,
 * laid out exactly what the entry count should be for each way a
 * week's 6 classes can be combined (1 for Combined YM/YW together, 4
 * when only one gender is combined that week, 6 when none are) and
 * was explicit that a class with nothing real planned yet still needs
 * its own line: "If a class is TBD or cancelled or something there
 * should still be an entry in the calendar saying 'Teachers: TBD' or
 * whatever." Hiding TBD broke exactly that -- a class that hadn't been
 * filled in yet just vanished from the count instead of showing as
 * "`<class>`: TBD". The per-row title logic right below already
 * produces exactly that string unmodified; TBD only ever needed to
 * stop being filtered out, nothing about how a row renders needed to
 * change. The "cancelled for all youth" collapse right below is
 * unaffected either way -- it only ever counted rows with
 * `cancelled = true`, which a plain TBD row never has.
 *
 * **An individual class row is suppressed once a Combined row already
 * covers that same class on the same date, 2026-11-04** (the user's
 * own report: a Combined YW week showed both "Combined YW: `<title>`"
 * AND the same title again for each of the 3 YW classes individually
 * -- "I want it listed once for the YW... and not individually and
 * collectively"). Root cause isn't a calendar bug alone -- it's a real
 * side effect of this app's own established overwrite behavior
 * (`overwriteClassesFromCombined`, `app/youth-activities/actions.ts`):
 * creating or editing a Combined activity stamps a real copy of it
 * onto every class it covers, on purpose, so each class's own
 * management grid has something to see/edit -- meaning the shared
 * Combined row and its per-class copies genuinely both exist in the
 * table at once. That's correct and necessary for the management
 * grids; it's only a problem here, where the calendar was blindly
 * showing every raw row as its own line. Fixed by always preferring
 * the Combined line for a class the Combined row already covers,
 * matching this app's own Combined-outranks-individual priority model
 * -- regardless of whether the individual copy's own content still
 * matches it exactly, so this can't quietly stop working the moment
 * someone edits one side without the other.
 */
function buildYouthActivityItems(youthActivities: CalendarYouthActivity[]): CalendarItem[] {
  const byDate = new Map<string, CalendarYouthActivity[]>();
  for (const a of youthActivities) {
    const list = byDate.get(a.activity_date) ?? [];
    list.push(a);
    byDate.set(a.activity_date, list);
  }

  const items: CalendarItem[] = [];
  for (const [date, allRows] of byDate) {
    const cancelledClasses = new Set<string>();
    for (const r of allRows) {
      if (!r.cancelled) continue;
      for (const cls of classesForCombinedGroup(r.group_name) ?? [r.group_name]) {
        cancelledClasses.add(cls);
      }
    }

    if (ACTIVITY_CLASSES.every((cls) => cancelledClasses.has(cls))) {
      const reasons = Array.from(
        new Set(allRows.filter((r) => r.cancelled && r.cancellation_note).map((r) => r.cancellation_note as string))
      );
      items.push({
        date,
        time: null,
        title: `Youth Activities Cancelled${reasons.length > 0 ? ` due to ${reasons.join("; ")}` : ""}`,
        kind: "youth",
        note: null,
        meetingLink: null,
      });
      continue;
    }

    const combinedCoveredClasses = new Set<string>();
    for (const r of allRows) {
      const covered = classesForCombinedGroup(r.group_name);
      if (covered) for (const cls of covered) combinedCoveredClasses.add(cls);
    }
    const rows = allRows.filter((r) => !combinedCoveredClasses.has(r.group_name));

    for (const r of rows) {
      const title = r.cancelled
        ? `${r.group_name}: ${r.title} (Cancelled${r.cancellation_note ? ` due to ${r.cancellation_note}` : ""})`
        : `${r.group_name}: ${r.title}`;
      items.push({ date, time: r.activity_time, title, kind: "youth", note: r.group_name, meetingLink: null });
    }
  }

  return items;
}

/**
 * Which non-Sacrament meeting types count as "an individual's own
 * meetings" for the calendar (2026-11-05, the user's own request: "can
 * we also have an individual's meetings to which they are typically
 * invited show up for them in their calendar view?"). Deliberately
 * excludes Sacrament Meeting -- it's already on this calendar via
 * `getCancelledSacramentMeetings` (cancelled-only, 2026-11-04, to avoid
 * showing a dot every single Sunday), and every ward member is
 * implicitly "invited" to it regardless of calling, so there's no real
 * "my meetings" distinction to draw for that one type here.
 */
const PERSONAL_MEETING_TYPES: MeetingTypeSlug[] = ["bishopric-meeting", "ward-council", "youth-council"];

interface PersonalMeetingRow {
  id: string;
  date: string;
  cancelled: boolean | null;
  cancellation_note: string | null;
  meeting_types: { slug: string } | { slug: string }[] | null;
}

async function getPersonalMeetingOccurrences(
  supabase: SupabaseClient,
  slugs: MeetingTypeSlug[],
  rangeStartIso: string,
  rangeEndIso: string
): Promise<PersonalMeetingRow[]> {
  if (slugs.length === 0) return [];
  const { data, error } = await supabase
    .from("meetings")
    .select("id, date, cancelled, cancellation_note, meeting_types!inner(slug)")
    .in("meeting_types.slug", slugs)
    .gte("date", rangeStartIso)
    .lte("date", rangeEndIso);
  if (error) throw new Error("Could not load your scheduled meetings.");
  return (data ?? []) as unknown as PersonalMeetingRow[];
}

/**
 * Resolves which meeting types should render as "my meetings" on the
 * calendar for the signed-in account -- two independent paths, unioned
 * (2026-11-05):
 *
 * - **By calling**: whichever of Bishopric Meeting/Ward Council/Youth
 *   Council `getVisibleMeetingTypesForUser` already resolves for this
 *   account -- the exact same calling -> `meeting_type_members` (or a
 *   granted viewing/planning/agenda_items feature) resolution the
 *   landing page's own "My meetings" tiles use, narrowed to just these
 *   three types (Sacrament Meeting is excluded by `PERSONAL_MEETING_TYPES`
 *   itself, see that constant's own comment).
 * - **Youth Council for every youth leader, regardless of calling**
 *   (the user's own explicit follow-up: "I would also like the Ward
 *   Youth Council meeting to show up in the calendar view of all youth
 *   leaders"). Reuses the same `isYouthLeader` idea this app's own nav
 *   resolution (`getNavSections()`, lib/data/nav-sections.ts) uses for
 *   its "My calling" section -- holding `youth_activity_planning`, or
 *   any calling-based teaching scope covering at least one YM/YW class
 *   (migration `104`, 2026-11-14, replacing the old blanket
 *   `youth_teaching_planning` feature check here). A youth leader's own calling very often
 *   doesn't map to Youth Council via `meeting_type_members` at all
 *   (that mapping is about who sits ON the council, not who leads a
 *   youth program it discusses), so this is a real, separate
 *   inclusion rule, not redundant with the calling-based path above.
 */
async function resolvePersonalMeetingTypes(supabase: SupabaseClient, userId: string, profile: SessionProfile | null): Promise<MeetingTypeSlug[]> {
  const slugs = new Set<MeetingTypeSlug>();

  // Resolved concurrently, each passed the personId getSessionUser()
  // already looked up, so neither re-queries `people` by profile_id a
  // second time in this request (2026-11-14 performance pass --
  // /calendar is fully public and hit by every signed-in visitor).
  const [visible, accessibleTeachingClasses] = await Promise.all([
    readVisibleMeetingTypesForUser(supabase, userId, profile?.features, profile?.personId),
    readAccessibleClasses(supabase, userId, profile?.features, profile?.personId),
  ]);
  for (const slug of visible) {
    if (PERSONAL_MEETING_TYPES.includes(slug)) slugs.add(slug);
  }

  const teachesYouth = accessibleTeachingClasses.some((c) => (TEACHING_CLASSES as readonly string[]).includes(c));
  if (teachesYouth || hasFeature(profile, "youth_activity_planning")) {
    slugs.add("youth-council");
  }

  return Array.from(slugs);
}

function buildPersonalMeetingItems(rows: PersonalMeetingRow[]): CalendarItem[] {
  return rows.map((row) => {
    const meetingType = Array.isArray(row.meeting_types) ? row.meeting_types[0] : row.meeting_types;
    const slug = (meetingType?.slug ?? "bishopric-meeting") as MeetingTypeSlug;
    const label = MEETING_TYPE_LABELS[slug];
    const title = row.cancelled ? `${label} (Cancelled${row.cancellation_note ? ` due to ${row.cancellation_note}` : ""})` : label;
    return {
      date: row.date,
      time: null,
      title,
      kind: "meeting",
      note: null,
      meetingLink: { id: row.id, view: "member" },
    };
  });
}

/**
 * `rangeStartIso`/`rangeEndIso` bound how far a recurring announcement
 * gets expanded into real per-occurrence items -- see
 * `announcementOccurrenceDates`'s own comment. Callers pass their own
 * currently-displayed range (the calendar page's own month grid,
 * including its leading/trailing days from adjacent months).
 */
export async function readCalendarItems({
  supabase, userId, profile, rangeStartIso, rangeEndIso, getWardEvents, getPublishedAnnouncements, getYouthActivities,
}: {
  supabase: SupabaseClient;
  userId: string | undefined;
  profile: SessionProfile | null;
  rangeStartIso: string;
  rangeEndIso: string;
  getWardEvents: () => Promise<Pick<WardEventRow, "event_date" | "event_time" | "title" | "location">[]>;
  getPublishedAnnouncements: () => Promise<(RecurrenceFields & { title: string; where_announced: string | null; start_time: string | null; start_date: string | null; end_date: string | null })[]>;
  getYouthActivities: () => Promise<CalendarYouthActivity[]>;
}): Promise<CalendarItem[]> {
  // Verified, not just logged in (2026-11-25 -- a real reported gap:
  // both of these were gated on plain `user`, so a signed-up-but-not-
  // yet-verified account saw every youth activity, including
  // unpublished ones, the moment they confirmed their email, well
  // before an admin ever linked them to a person). Matches the same
  // fix applied to /youth-activities and both Lessons pages.
  const isVerified = Boolean(userId && profile?.isLinked);

  // Resolved before the main Promise.all below, since it needs the
  // user's own id/profile first and then feeds the personal-meetings
  // query that goes into that same batch.
  const personalMeetingTypes = isVerified && userId ? resolvePersonalMeetingTypes(supabase, userId, profile) : Promise.resolve([]);

  const [cancelledSacramentMeetings, wardEvents, announcements, youthActivities, personalMeetings] = await Promise.all([
    getCancelledSacramentMeetings(supabase, rangeStartIso, rangeEndIso),
    getWardEvents(),
    getPublishedAnnouncements(),
    isVerified ? getYouthActivities() : Promise.resolve([]),
    personalMeetingTypes.then((types) => getPersonalMeetingOccurrences(supabase, types, rangeStartIso, rangeEndIso)),
  ]);

  const items: CalendarItem[] = [];

  for (const meeting of cancelledSacramentMeetings) {
    items.push({
      date: meeting.date,
      time: null,
      title: `Sacrament Meeting (No Sacrament Meeting${meeting.cancellation_note ? ` due to ${meeting.cancellation_note}` : ""})`,
      kind: "sacrament",
      note: null,
      meetingLink: { id: meeting.id, view: "public" },
    });
  }

  for (const e of wardEvents) {
    items.push({
      date: e.event_date,
      time: e.event_time,
      title: e.title,
      kind: "ward",
      note: e.location,
      meetingLink: null,
    });
  }

  for (const an of announcements) {
    const whereChecked = parseMultiSelectValue(an.where_announced, ANNOUNCEMENT_WHERE);
    if (!whereChecked.includes(CALENDAR_ANNOUNCEMENT_LABEL)) continue;
    if (an.recurrence) {
      for (const date of announcementOccurrenceDates(an, rangeStartIso, rangeEndIso)) {
        items.push({ date, time: an.start_time, title: an.title, kind: "announcement", note: null, meetingLink: null });
      }
      continue;
    }
    if (!an.start_date) continue; // nothing to place on the grid
    items.push({
      date: an.start_date,
      time: an.start_time,
      title: an.title,
      kind: "announcement",
      note: null,
      meetingLink: null,
    });
  }

  items.push(...buildYouthActivityItems(youthActivities));
  items.push(...buildPersonalMeetingItems(personalMeetings));

  return items;
}
