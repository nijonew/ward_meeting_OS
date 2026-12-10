import type { TemplateElementRow } from "@/lib/data/meeting-elements";
import type { RoleAssignmentValue } from "@/lib/data/meeting-elements";
import type { ElementNoteValue } from "@/lib/data/meeting-element-notes";
import type { MusicRow, SpeakerRow, PlanningInfo, RabnmRow } from "@/lib/data/sacrament-planning";
import type { PersonOption } from "@/lib/data/people";
import type { VisitingAuthorityRow } from "@/lib/data/visiting-authorities";
import type { CallableCallingItem } from "@/lib/data/calling-planning";
import type { CallableRabnmItem } from "@/lib/data/sacrament-rabnm-planning";
import type { PulledAnnouncement } from "@/lib/data/sacrament-announcements";
import type { ReviewAnnouncement, PreviousMeetingMinutes } from "@/lib/data/meeting-review";
import type { BuildingAssignmentReminder } from "@/lib/data/building-assignment";
import { slotLabel } from "@/lib/data/sacrament-constants";
import type { WardBusinessSectionKey } from "@/lib/data/ward-settings";

/**
 * The planning view's agenda grid, built 2026-09-09 from the user's own
 * real spreadsheet agenda: "I want them to also be more agenda-like.
 * single line for each element with a field that can be edited after
 * being pre-filled." One row per agenda element, in the meeting's own
 * element order, label on the left and its editable value on the right
 * -- replacing the old stack of one-bordered-box-per-element, each with
 * its own Save button, plus separate Music/Speakers sections tacked on
 * below out of agenda order.
 *
 * Reworked the same day, line by line, from the user's own notes
 * against a real agenda screenshot -- see each row kind's own comment
 * below for what changed and why. Ward Business moved to its own page
 * (/meetings/[id]/ward-business) at the time, since its own add/remove
 * controls couldn't be real <form>s nested inside this grid's single
 * big <form> (HTML forbids nested forms) -- it rendered as a
 * banner-with-link row right here instead of a real field. Moved back
 * inline 2026-10-03 (see the `ward_business` row kind's own comment
 * below) once its add/remove actions were rebuilt as plain buttons
 * instead of real `<form>`s, sidestepping the nesting problem
 * entirely. Speakers & Music got the its-own-page treatment too,
 * briefly, then moved back inline a different way
 * (2026-09-10, the
 * user's own follow-up: "move the speaker/music management items
 * directly into the agenda rather than by link") -- the page renders
 * it as its own component sitting *between* two separate
 * `AgendaGridForm` instances instead (siblings, not descendants) --
 * see app/meetings/[id]/planning/page.tsx and
 * SacramentProgramSection.tsx for that split.
 *
 * These row shapes are deliberately plain serializable data: the page
 * (a Server Component) resolves every element against its real storage
 * table here, and AgendaGridForm (a Client Component) just renders
 * inputs from it. Each row carries the exact form field name(s)
 * saveAgendaGrid will parse back out, so the encoding lives in one
 * place rather than being duplicated across renderer and action.
 */
export type AgendaRow =
  /** A script cue with nothing to enter -- "Recognize Music" (before it
   *  grew fields, see below), "Sacrament Administered", etc.
   *  (resolution_kind 'none'). */
  | { kind: "banner"; id: string; label: string; note?: string; href?: string }
  /** A bold section divider with no data of its own -- e.g.
   *  "Administration of the Sacrament", grouping the rows under it. */
  | { kind: "section"; id: string; label: string }
  /** One person picker -- presiding, conducting, prayers. `eligiblePeople`
   *  is the calling-restricted list for this specific element (2026-09-09,
   *  the user's own words: "all dropdowns should follow the rules for the
   *  field by calling rather than have all people in the dropdown") --
   *  already resolved by the page (falls back to every active person when
   *  no calling-based rule is configured for this element at all). */
  | { kind: "person"; id: string; label: string; field: string; value: string; eligiblePeople: PersonOption[] }
  /** One line of free text. */
  | { kind: "text"; id: string; label: string; field: string; value: string; placeholder?: string }
  /** A person plus a line of text (spiritual thought, handbook training). */
  | {
      kind: "person_text";
      id: string;
      label: string;
      personField: string;
      textField: string;
      personValue: string;
      textValue: string;
    }
  /** Hymn number + title (+ performer, for musical numbers). */
  | {
      kind: "music";
      id: string;
      label: string;
      numberField: string;
      titleField: string;
      performerField: string;
      numberValue: string;
      titleValue: string;
      performerValue: string;
      showPerformer: boolean;
    }
  /** Speaker slot: a person (or a guest name) plus a topic. */
  | {
      kind: "speaker";
      id: string;
      label: string;
      personField: string;
      guestField: string;
      topicField: string;
      personValue: string;
      guestValue: string;
      topicValue: string;
    }
  /** Recognize Music: Chorister + Organist, together on one line
   *  (2026-09-09, the user's own request: "remove organist and
   *  chorister as their own lines, but put both in-line on the
   *  recognize music line"). Still writes straight to
   *  sacrament_assignments -- storage is unchanged. Each one got its
   *  own guest option (2026-10-07, "a way to have a guest organist and
   *  chorister"), so these two use the two-part "role::<key>::person_id"/
   *  "::guest_name" encoding (same shape Speaker/Youth Speaker and
   *  Visiting Authorities already use) instead of the bare "role::<key>"
   *  every other person_role row still uses -- saveAgendaGrid parses
   *  both shapes. */
  | {
      kind: "recognize_music";
      id: string;
      label: string;
      /** `::person_id`/`::guest_name` pair per role (2026-10-07, "a way
       *  to have a guest organist and chorister") -- same person-or-
       *  guest shape as Speaker/Youth Speaker and Visiting Authorities,
       *  rendered via the same SpeakerPersonOrGuestField component.
       *  saveAgendaGrid parses both the old bare `role::<key>` shape
       *  (every other person_role element) and this two-part one. */
      choristerPersonField: string;
      choristerGuestField: string;
      organistPersonField: string;
      organistGuestField: string;
      choristerValue: string;
      organistValue: string;
      choristerGuestValue: string;
      organistGuestValue: string;
      choristerEligible: PersonOption[];
      organistEligible: PersonOption[];
    }
  /** Stake Business: a yes/no toggle, and (only if yes) a short answer
   *  for who's announcing it (2026-09-09, the user's own request --
   *  replaces what used to be free text describing the business
   *  itself). */
  | {
      kind: "stake_business";
      id: string;
      label: string;
      toggleField: string;
      announcerField: string;
      hasStakeBusiness: boolean;
      announcerValue: string;
      /** Whoever is already listed under Visiting Authorities on this
       *  meeting, by display name -- the announcer is almost always one
       *  of them (2026-12-09, the user's own request: "selected via
       *  dropdown of the visiting authorities listed in the earlier
       *  visiting authority field or by write-in"). Suggestions only:
       *  `stake_business` is a plain text column, so anything typed is
       *  kept as-is and a name that isn't on this list is fine. */
      announcerOptions: string[];
    }
  /** Visiting Authorities: a dynamic number of person-or-guest rows,
   *  one line each, a "+" to add another (2026-10-03, the user's own
   *  request: "much like the other dropdowns on the page, but with a +
   *  button underneath the dropdown to add a second row... reused
   *  inline rather than a separate management page). `fieldPrefix` is
   *  the field-name root each row's index nests under
   *  (`<fieldPrefix>::<n>::person_id` / `::guest_name`) --
   *  `saveAgendaGrid` collects every row under it, drops genuinely
   *  blank ones, and replaces the meeting's whole
   *  sacrament_visiting_authorities list with what's left, since this
   *  renders as a single field group rather than individually
   *  addressable rows. `rows` is empty for a meeting with none saved
   *  yet -- the field itself always shows at least one row regardless,
   *  same as it would for any other empty dropdown. */
  | {
      kind: "visiting_authorities";
      id: string;
      label: string;
      fieldPrefix: string;
      rows: { personId: string; guestName: string }[];
      eligiblePeople: PersonOption[];
    }
  /** Ward Business, inline (2026-10-03, the user's own request: "update
   *  ward business like we just did the visiting authorities," then
   *  reworked again the same day into just two sections, both entirely
   *  Calling-Planning-sourced -- see WardBusinessField.tsx's own top
   *  comment for the full history). Every action under this row is an
   *  immediate plain-button server action (WardBusinessField.tsx), not
   *  a deferred grid field -- this row carries data only, no field
   *  names of its own, unlike every other kind here. */
  | {
      kind: "ward_business";
      id: string;
      label: string;
      items: RabnmRow[];
      callableCallings: CallableCallingItem[];
      callableReleases: CallableCallingItem[];
      callableRabnm: CallableRabnmItem[];
      /** Which order the Releases/Callings/RABNM subsections render in
       *  (migration 091) -- see ward-settings.ts's own doc comment. */
      sectionOrder: WardBusinessSectionKey[];
    }
  /** Announcements, inline (2026-10-11, the user's own request: "I want
   *  to be able to select the announcements that need to be included in
   *  sacrament meeting... then I want the details of the announcement
   *  to appear in the planning and conducting view"). Same shape as
   *  `ward_business` -- a pull action with a real side effect on the
   *  `announcements` table itself, so this carries data only, no field
   *  names of its own. Replaces the old plain `banner` cue this element
   *  fell through to (resolution_kind 'none', no real wiring at all).
   *  `id` is this specific `meeting_planned_elements` row -- since a
   *  meeting can have more than one Announcements block (migration
   *  074, 2026-10-11), this doubles as the block identifier a pull
   *  needs to say which one it's acting on. */
  | {
      kind: "announcements";
      id: string;
      label: string;
      items: PulledAnnouncement[];
      pullable: PulledAnnouncement[];
    }
  /** Bishopric Meeting/Ward Council/Youth Council's Review section,
   *  split into two real, independent elements (2026-10-27, the user's
   *  own report: "previous minutes and announcements have been lumped
   *  together and I want them to be separate") -- previously one
   *  hardcoded block (ReviewSection.tsx) always rendered together,
   *  outside the normal per-element system entirely. Both are
   *  read-only, synthesized from existing data the same way as before
   *  -- nothing here is saved through the grid. Deliberately a
   *  different key than Sacrament Meeting's own `"announcements"` --
   *  that one means a genuinely different mechanism (an explicit pull
   *  from a standing pool), not this type's live `where_announced`
   *  read. */
  | { kind: "review_announcements"; id: string; label: string; items: ReviewAnnouncement[] }
  | { kind: "previous_meeting_minutes"; id: string; label: string; minutes: PreviousMeetingMinutes | null };

/** Music types that only ever have one per meeting -- rendered as a
 *  single row with no slot. */
const SINGLETON_MUSIC_TYPES = ["opening_hymn", "sacrament_hymn", "closing_hymn"];
/** Kept for any repeatable `music`/`person_slot` element a template
 *  might still list -- Sacrament Meeting's own templates no longer
 *  include any (migration 046: Speakers/Youth Speakers/Intermediate
 *  Hymn/Musical Numbers moved to their own freely add/remove list, see
 *  lib/data/sacrament-program.ts), but this stays as a safe fallback
 *  rather than assuming no other template will ever use one. */
const MAX_MUSIC_SLOTS: Record<string, number> = { intermediate_hymn: 3, musical_number: 6 };

export const FIELD_SEPARATOR = "::";

export interface AgendaRowInputs {
  elements: TemplateElementRow[];
  roleAssignments: Record<string, RoleAssignmentValue>;
  elementNotes: Record<string, ElementNoteValue>;
  isSacrament: boolean;
  planning: PlanningInfo | null;
  music: MusicRow[];
  speakersAdults: SpeakerRow[];
  speakersYouth: SpeakerRow[];
  /** Already-saved Visiting Authorities, in order -- see that row
   *  kind's own comment above. */
  visitingAuthorities: VisitingAuthorityRow[];
  /** Already-saved Ward Business items (sacrament_rabnm), and the
   *  Calling Planning pull candidates for the Releases/Callings
   *  sections -- see the `ward_business` row kind's own comment above. */
  rabnm: RabnmRow[];
  callableCallings: CallableCallingItem[];
  callableReleases: CallableCallingItem[];
  callableRabnm: CallableRabnmItem[];
  /** Which order Ward Business's subsections render in (migration
   *  091) -- see the `ward_business` row kind's own comment above. */
  wardBusinessSectionOrder: WardBusinessSectionKey[];
  /** Already pulled into this meeting, grouped by which specific
   *  Announcements block (`meeting_planned_elements` row id) each one
   *  belongs to -- a meeting can have more than one (migration 074,
   *  2026-10-11) -- plus the general pool still available to pull in,
   *  shared across every block. See the `announcements` row kind's
   *  own comment above. */
  announcementsByPlannedElement: Map<string, PulledAnnouncement[]>;
  pullableAnnouncements: PulledAnnouncement[];
  /** Calling-restricted eligible-people list per person_role element key
   *  -- null means no calling-based rule is configured, fall back to
   *  `allPeople`. See getEligiblePeopleByElementKey (lib/data/rotations.ts). */
  eligibilityByKey: Record<string, PersonOption[] | null>;
  allPeople: PersonOption[];
  /** Presiding defaults to whoever holds the Bishop calling when no
   *  sacrament_assignments row exists yet for it (2026-09-09: "Default
   *  presiding to the bishop"). Null when the Bishop calling itself is
   *  vacant -- the row is simply left blank, same as any other
   *  unassigned role. */
  defaultPresidingId: string | null;
  /** Review section content for Bishopric Meeting/Ward Council/Youth
   *  Council -- see the `review_announcements`/`previous_meeting_minutes`
   *  row kinds' own comment above. Empty/null for Sacrament Meeting,
   *  which has neither element in its own catalog. */
  reviewAnnouncements: ReviewAnnouncement[];
  previousMinutes: PreviousMeetingMinutes | null;
  /** Building Assignment Reminder (migration 117) -- "this month"/
   *  "next month," resolved relative to this meeting's own scheduled
   *  date. `{ thisMonth: null, nextMonth: null }` for Sacrament
   *  Meeting, which has no such element in its own catalog. */
  buildingAssignment: BuildingAssignmentReminder;
}

/** How many rows a repeatable element gets: what the meeting's own
 *  template asks for, but never fewer than what's already been entered
 *  -- lowering slot_count later must not orphan (or silently hide) a
 *  speaker/hymn someone already filled in. Plus one spare when there's
 *  room, so another can be added without editing the template first. */
function slotRowCount(requested: number | null, used: number, max: number): number {
  return Math.min(Math.max(requested ?? 1, used) + (used >= (requested ?? 1) ? 1 : 0), max);
}

export function buildAgendaRows({
  elements,
  roleAssignments,
  elementNotes,
  isSacrament,
  planning,
  music,
  speakersAdults,
  speakersYouth,
  visitingAuthorities,
  rabnm,
  callableCallings,
  callableReleases,
  callableRabnm,
  wardBusinessSectionOrder,
  announcementsByPlannedElement,
  pullableAnnouncements,
  eligibilityByKey,
  allPeople,
  defaultPresidingId,
  reviewAnnouncements,
  previousMinutes,
  buildingAssignment,
}: AgendaRowInputs): AgendaRow[] {
  const rows: AgendaRow[] = [];

  const musicByType = new Map<string, MusicRow[]>();
  for (const item of music) {
    musicByType.set(item.type, [...(musicByType.get(item.type) ?? []), item]);
  }

  const speakerBySlot = new Map<string, SpeakerRow>();
  for (const s of [...speakersAdults, ...speakersYouth]) speakerBySlot.set(s.slot, s);

  const eligibleFor = (key: string): PersonOption[] => eligibilityByKey[key] ?? allPeople;

  /** Highest 1-based index actually used by existing `<prefix>_N` rows. */
  const highestUsedIndex = (prefix: string, slots: Iterable<string>): number => {
    let highest = 0;
    for (const slot of slots) {
      if (!slot.startsWith(`${prefix}_`)) continue;
      const n = Number(slot.slice(prefix.length + 1));
      if (Number.isFinite(n) && n > highest) highest = n;
    }
    return highest;
  };

  for (const el of elements) {
    const key = el.key;

    // Ward Business, inline (2026-10-03) -- see this row kind's own
    // comment above for the full history.
    if (isSacrament && key === "ward_business") {
      rows.push({
        kind: "ward_business",
        id: el.id,
        label: el.label,
        items: rabnm,
        callableCallings,
        callableReleases,
        callableRabnm,
        sectionOrder: wardBusinessSectionOrder,
      });
      continue;
    }

    // Announcements, inline (2026-10-11) -- see this row kind's own
    // comment above. Checked before the generic switch since it's
    // still catalogued as resolution_kind 'none' but now carries real
    // data instead of falling through to a plain banner.
    if (isSacrament && key === "announcements") {
      rows.push({
        kind: "announcements",
        id: el.id,
        label: el.label,
        items: announcementsByPlannedElement.get(el.id) ?? [],
        pullable: pullableAnnouncements,
      });
      continue;
    }

    // Review section content, split into two real elements (2026-10-27)
    // -- see these two row kinds' own comment above. Not Sacrament
    // Meeting -- that type has neither element in its catalog.
    if (!isSacrament && key === "review_announcements") {
      rows.push({ kind: "review_announcements", id: el.id, label: el.label, items: reviewAnnouncements });
      continue;
    }
    if (!isSacrament && key === "previous_meeting_minutes") {
      rows.push({ kind: "previous_meeting_minutes", id: el.id, label: el.label, minutes: previousMinutes });
      continue;
    }

    // Building Assignment Reminder (migration 117, 2026-12-05) -- the
    // user's own request: "a new reminders meeting element available
    // in all non-sacrament meetings of what assignment is for this
    // month and what assignment is for next month." Reuses the plain
    // `banner` row kind (no fields of its own to save -- every bit of
    // its content is computed from the Building Assignment Rotation
    // Table Admin table, not stored per-meeting) rather than a new
    // AgendaRow variant.
    if (!isSacrament && key === "building_assignment_reminder") {
      const { thisMonth, nextMonth } = buildingAssignment;
      rows.push({
        kind: "banner",
        id: el.id,
        label: el.label,
        note: thisMonth || nextMonth ? `This month: ${thisMonth ?? "—"} · Next month: ${nextMonth ?? "—"}` : undefined,
      });
      continue;
    }

    // Visiting Authorities (2026-10-03, the user's own request: a
    // calling-restricted multi-select -- Stake Presidency + High
    // Council -- plus a write-in option, multiple per meeting).
    // Rendered inline, "much like the other dropdowns on the page"
    // (the user's own words, 2026-10-03 follow-up, reversing this
    // element's first pass as its own separate management page) --
    // the dynamic row count is handled entirely client-side
    // (VisitingAuthoritiesField in AgendaGridForm.tsx just adds/removes
    // rows in React state), so unlike Ward Business/Speakers & Music
    // this never needs its own real `<form>`s and can live directly in
    // this grid's single big one. Still cataloged as resolution_kind
    // 'free_text' (checked before the generic switch, same as Ward
    // Business/Stake Business/Recognize Music above) -- it was never
    // actually wired into the live agenda before this, so there's no
    // existing free-text data this displaces.
    if (isSacrament && key === "visiting_authorities") {
      rows.push({
        kind: "visiting_authorities",
        id: el.id,
        label: el.label,
        fieldPrefix: "visiting_authority",
        rows: visitingAuthorities.map((v) => ({ personId: v.personId, guestName: v.guestName })),
        eligiblePeople: eligibleFor(key),
      });
      continue;
    }

    // Stake Business (2026-09-09: yes/no toggle + optional announcer,
    // replacing free text) -- checked before the generic switch since
    // it's still catalogued as resolution_kind 'free_text' but no
    // longer rendered as one.
    if (isSacrament && key === "stake_business") {
      rows.push({
        kind: "stake_business",
        id: el.id,
        label: el.label,
        toggleField: `planning${FIELD_SEPARATOR}has_stake_business`,
        announcerField: `planning${FIELD_SEPARATOR}stake_business`,
        hasStakeBusiness: planning?.has_stake_business ?? false,
        announcerValue: planning?.stake_business ?? "",
        announcerOptions: visitingAuthorities
          .map((v) => v.displayName)
          .filter((name, i, all) => name && all.indexOf(name) === i),
      });
      continue;
    }

    // Recognize Music (2026-09-09: Chorister + Organist inline, no
    // longer their own lines) -- checked before the switch since it's
    // catalogued as resolution_kind 'none' but now carries two real
    // fields.
    if (isSacrament && key === "recognize_music") {
      rows.push({
        kind: "recognize_music",
        id: el.id,
        label: el.label,
        choristerPersonField: `role${FIELD_SEPARATOR}chorister${FIELD_SEPARATOR}person_id`,
        choristerGuestField: `role${FIELD_SEPARATOR}chorister${FIELD_SEPARATOR}guest_name`,
        organistPersonField: `role${FIELD_SEPARATOR}organist${FIELD_SEPARATOR}person_id`,
        organistGuestField: `role${FIELD_SEPARATOR}organist${FIELD_SEPARATOR}guest_name`,
        choristerValue: roleAssignments["chorister"]?.assigned_to_id ?? "",
        organistValue: roleAssignments["organist"]?.assigned_to_id ?? "",
        choristerGuestValue: roleAssignments["chorister"]?.guest_name ?? "",
        organistGuestValue: roleAssignments["organist"]?.guest_name ?? "",
        choristerEligible: eligibleFor("chorister"),
        organistEligible: eligibleFor("organist"),
      });
      continue;
    }

    // Administration of the Sacrament (2026-09-09: a section heading
    // grouping Sacrament Hymn with the new "Sacrament Administered" cue
    // right after it, migration 046) -- the heading itself isn't a real
    // catalog element, just a divider synthesized here whenever the
    // Sacrament Hymn is about to render.
    if (isSacrament && key === "sacrament_hymn") {
      rows.push({ kind: "section", id: `${el.id}-section`, label: "Administration of the Sacrament" });
    }

    // Closing (2026-09-10: the meeting split into four named sections
    // -- Opening, Administration of the Sacrament, Teaching Program,
    // Closing -- per the user's own request). Same synthesized-divider
    // approach as Administration of the Sacrament above, just anchored
    // to Closing Hymn instead of Sacrament Hymn.
    if (isSacrament && key === "closing_hymn") {
      rows.push({ kind: "section", id: `${el.id}-section`, label: "Closing" });
    }

    switch (el.resolution_kind) {
      case "person_role":
        rows.push({
          kind: "person",
          id: el.id,
          label: el.label,
          field: `role${FIELD_SEPARATOR}${key}`,
          value: roleAssignments[key]?.assigned_to_id ?? (key === "presiding" ? defaultPresidingId ?? "" : ""),
          eligiblePeople: eligibleFor(key),
        });
        break;

      case "free_text":
        rows.push({
          kind: "text",
          id: el.id,
          label: el.label,
          field: `note${FIELD_SEPARATOR}${key}${FIELD_SEPARATOR}text`,
          value: elementNotes[key]?.text_value ?? "",
        });
        break;

      case "person_and_text":
        rows.push({
          kind: "person_text",
          id: el.id,
          label: el.label,
          personField: `note${FIELD_SEPARATOR}${key}${FIELD_SEPARATOR}person`,
          textField: `note${FIELD_SEPARATOR}${key}${FIELD_SEPARATOR}text`,
          personValue: elementNotes[key]?.person_id ?? "",
          textValue: elementNotes[key]?.text_value ?? "",
        });
        break;

      case "music": {
        const existing = musicByType.get(key) ?? [];

        if (SINGLETON_MUSIC_TYPES.includes(key)) {
          const item = existing[0];
          rows.push({
            kind: "music",
            id: el.id,
            label: el.label,
            numberField: `music${FIELD_SEPARATOR}${key}${FIELD_SEPARATOR}-${FIELD_SEPARATOR}number`,
            titleField: `music${FIELD_SEPARATOR}${key}${FIELD_SEPARATOR}-${FIELD_SEPARATOR}title`,
            performerField: `music${FIELD_SEPARATOR}${key}${FIELD_SEPARATOR}-${FIELD_SEPARATOR}performer`,
            numberValue: item?.hymn_number ?? "",
            titleValue: item?.piece_name ?? "",
            performerValue: item?.group_name ?? item?.individual_name ?? "",
            showPerformer: false,
          });
          break;
        }

        // Fallback path -- no current Sacrament Meeting template lists a
        // repeatable music element anymore (see the file comment above).
        const max = MAX_MUSIC_SLOTS[key] ?? 1;
        const used = highestUsedIndex(
          key,
          existing.map((m) => m.slot ?? "")
        );
        const count = slotRowCount(el.slot_count, used, max);
        for (let i = 1; i <= count; i++) {
          const slot = `${key}_${i}`;
          const item = existing.find((m) => m.slot === slot);
          rows.push({
            kind: "music",
            id: `${el.id}-${slot}`,
            label: count > 1 ? slotLabel(slot) : el.label,
            numberField: `music${FIELD_SEPARATOR}${key}${FIELD_SEPARATOR}${slot}${FIELD_SEPARATOR}number`,
            titleField: `music${FIELD_SEPARATOR}${key}${FIELD_SEPARATOR}${slot}${FIELD_SEPARATOR}title`,
            performerField: `music${FIELD_SEPARATOR}${key}${FIELD_SEPARATOR}${slot}${FIELD_SEPARATOR}performer`,
            numberValue: item?.hymn_number ?? "",
            titleValue: item?.piece_name ?? "",
            performerValue: item?.group_name ?? item?.individual_name ?? "",
            showPerformer: key === "musical_number",
          });
        }
        break;
      }

      case "person_slot": {
        // Fallback path -- see the "music" case's own comment above;
        // Sacrament Meeting no longer templates person_slot elements
        // either.
        const variant = key === "youth_speaker" ? "youth" : "adults";
        const pool = variant === "youth" ? speakersYouth : speakersAdults;
        const used = highestUsedIndex(
          key,
          pool.map((s) => s.slot)
        );
        const count = slotRowCount(el.slot_count, used, 9);
        for (let i = 1; i <= count; i++) {
          const slot = `${key}_${i}`;
          const existing = speakerBySlot.get(slot);
          rows.push({
            kind: "speaker",
            id: `${el.id}-${slot}`,
            label: slotLabel(slot),
            personField: `speaker${FIELD_SEPARATOR}${variant}${FIELD_SEPARATOR}${slot}${FIELD_SEPARATOR}person`,
            guestField: `speaker${FIELD_SEPARATOR}${variant}${FIELD_SEPARATOR}${slot}${FIELD_SEPARATOR}guest`,
            topicField: `speaker${FIELD_SEPARATOR}${variant}${FIELD_SEPARATOR}${slot}${FIELD_SEPARATOR}topic`,
            personValue: existing?.speaker_id ?? "",
            guestValue: existing?.guest_speaker_name ?? "",
            topicValue: existing?.topic ?? "",
          });
        }
        break;
      }

      // Dynamic section dividers (2026-10-19, Bishopric Meeting/Ward
      // Council/Youth Council only -- migration 078) -- a real,
      // freely-movable catalog element, unlike Sacrament Meeting's own
      // synthesized dividers above (anchored by adjacency to a specific
      // key). Reuses the same "section" AgendaRow kind; its position on
      // the page is whatever this element's own sort_order says, so
      // moving it via the existing Agenda Elements editor (Move Up/
      // Down, already built) is the entire mechanism -- no anchoring
      // logic needed here at all.
      case "section":
        rows.push({ kind: "section", id: el.id, label: el.label });
        break;

      case "none":
      default:
        rows.push({ kind: "banner", id: el.id, label: el.label });
        break;
    }
  }

  return rows;
}

/**
 * Groups a flat, already-ordered AgendaRow list into renderable chunks
 * for Sacrament Meeting's own Planning page (2026-12-10, fixing a real
 * report: "The elements of sacrament meeting are pulling into the
 * planning view out of order from the order in the element order
 * view"). Three row kinds -- `visiting_authorities`, `ward_business`,
 * `announcements` -- have always needed their own real `<form>`(s)
 * (add/remove/reorder actions with their own submit), which can't
 * nest inside the single big agenda-grid `<form>` HTML forbids
 * nesting forms in. The Planning page used to render all of them in
 * one hardcoded order, right after the ENTIRE opening-half grid,
 * regardless of where each one's own `sort_order` actually placed it
 * among the ordinary elements -- so dragging Visiting Authorities (or
 * Ward Business, or Announcements) around in the "Element Order"
 * editor had no visible effect on where it actually showed up here.
 *
 * This walks the row list once and cuts a new "grid" segment every
 * time one of those three kinds is hit, so the caller can render each
 * special row's own dedicated component -- and resume a fresh grid
 * chunk right where the flow left off -- in the exact sequence the
 * elements are actually ordered in. `ward_business`/`visiting_authorities`
 * can only ever appear once each (every other element key, besides
 * `announcements`, is limited to one instance by `edit_meeting_template`'s
 * own `add` action); `announcements` can repeat, each becoming its own
 * segment carrying that one row.
 */
export type AgendaSegment =
  | { type: "grid"; id: string; rows: AgendaRow[] }
  | { type: "visiting_authorities" }
  | { type: "ward_business" }
  | { type: "announcements"; row: Extract<AgendaRow, { kind: "announcements" }> };

export function segmentAgendaRows(rows: AgendaRow[], idPrefix: string): AgendaSegment[] {
  const segments: AgendaSegment[] = [];
  let current: AgendaRow[] = [];
  let gridCount = 0;
  const flushGrid = () => {
    if (current.length > 0) {
      segments.push({ type: "grid", id: `${idPrefix}-${gridCount++}`, rows: current });
      current = [];
    }
  };
  for (const row of rows) {
    if (row.kind === "visiting_authorities") {
      flushGrid();
      segments.push({ type: "visiting_authorities" });
    } else if (row.kind === "ward_business") {
      flushGrid();
      segments.push({ type: "ward_business" });
    } else if (row.kind === "announcements") {
      flushGrid();
      segments.push({ type: "announcements", row });
    } else {
      current.push(row);
    }
  }
  flushGrid();
  return segments;
}

/**
 * Splits an ordered element list into named sections at every
 * `resolution_kind === 'section'` divider (2026-10-19) -- the generic
 * version of the single before/after split
 * app/meetings/[id]/planning/page.tsx already used for Agenda Items
 * (`agendaItemsIndex`), now covering Bishopric Meeting/Ward Council/
 * Youth Council's four named sections (Devotional/Review/Discussion/
 * Closing). The divider element itself is consumed here, not left in
 * `elements` -- both Planning and the read-only Public view render
 * each section's own heading directly from `label`, not from a grid
 * row. The first section (before any divider) always has `label: null`
 * -- in practice empty for every template this seeds, but not assumed
 * so a meeting missing its own Devotional divider (e.g. one created
 * before migration 078 ran) still renders everything, just ungrouped.
 */
export interface AgendaSection {
  label: string | null;
  elements: TemplateElementRow[];
}

export function splitIntoSections(elements: TemplateElementRow[]): AgendaSection[] {
  const sections: AgendaSection[] = [{ label: null, elements: [] }];
  for (const el of elements) {
    if (el.resolution_kind === "section") {
      sections.push({ label: el.label, elements: [] });
      continue;
    }
    sections[sections.length - 1].elements.push(el);
  }
  return sections;
}
