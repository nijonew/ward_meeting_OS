import type { SupabaseClient } from "@supabase/supabase-js";
import { readTemplateElements, readPlannedElements, readRoleAssignments } from "./meeting-elements-read";
import { readElementNotes } from "./meeting-element-notes-read";
import { readSacramentPlanningData } from "./sacrament-planning-read";
import { readActivePeople } from "./people-read";
import { readSacramentProgramItems } from "./sacrament-program-read";
import { resolveProgramItems, type ResolvedProgramItem } from "./sacrament-program-shared";
import { readVisitingAuthorities } from "./visiting-authorities-read";
import { readAnnouncementsByPlannedElement } from "./sacrament-announcements-read";
import { buildConductingRows, type ConductingRow } from "./conducting-rows";
import { readTitlePrefixesForAssignments } from "./person-display-data";
import { resolveHymnUrl, type HymnalIndexEntry } from "./hymnal-shared";

export interface ConductingScript {
  meetingTitle: string;
  meetingDate: string;
  specialFormat: string;
  rows: ConductingRow[];
}

/** One row per Speakers & Music item, in the meeting's own chosen order
 *  (2026-09-10: this used to be grouped by type -- all youth speakers,
 *  then intermediate hymns, then musical numbers, then adult speakers
 *  -- regardless of the order actually saved; now that the planning
 *  view lets these interleave freely, the script has to follow the
 *  same real order or it stops matching what's on the agenda).
 *  Speaker/Youth Speaker rows are value-only (a name isn't "suggested
 *  wording" the way a hymn intro is, per the user's own scoping of
 *  this redesign); Musical Number/Intermediate Hymn/Testimony/Primary
 *  Program get a suggested line too. */
function programItemRow(
  item: ResolvedProgramItem,
  peopleById: Map<string, string>,
  hymnalIndex: HymnalIndexEntry[]
): ConductingRow {
  switch (item.kind) {
    case "speaker":
    case "youth_speaker": {
      const name = item.personId ? peopleById.get(item.personId) ?? "(not entered)" : item.guestName || "(not entered)";
      return { id: item.id, kind: "field", label: item.label, value: name, wording: null };
    }
    case "musical_number": {
      const performer = item.performer || "(performer not entered)";
      return {
        id: item.id,
        kind: "field",
        label: item.label,
        value: `${item.title || "(title not entered)"} — ${performer}`,
        wording: `We will now be favored with a musical number, "${item.title || "(title not entered)"}", performed by ${performer}.`,
      };
    }
    case "intermediate_hymn":
      return {
        id: item.id,
        kind: "field",
        label: item.label,
        value: `${item.hymnNumber || "?"} ${item.title || "(title not entered)"}`.trim(),
        wording: `Intermediate hymn number ${item.hymnNumber || "?"}, ${item.title || "(title not entered)"}.`,
        // 2026-11-28, the user's own request -- same link the public
        // program and Planning's own live pre-fill already resolve.
        url: item.hymnNumber ? resolveHymnUrl(item.hymnNumber, hymnalIndex) : null,
      };
    case "testimony":
      return {
        id: item.id,
        kind: "banner",
        label: "Testimonies",
        value: null,
        wording: "We now invite members of the ward to bear their testimonies.",
      };
    case "primary_program":
      // Added 2026-10-24 -- a real case, not the old shared default
      // with testimony: both used to fall into one `case "testimony":
      // default:` block, which would have wrongly announced "We now
      // invite members of the ward to bear their testimonies" for a
      // Primary Program item once this kind existed.
      return {
        id: item.id,
        kind: "banner",
        label: "Primary Program",
        value: null,
        wording: "We now invite the Primary to present their program.",
      };
    default:
      return {
        id: item.id,
        kind: "banner",
        label: item.label,
        value: null,
        wording: null,
      };
  }
}

/**
 * The Conducting view's data, rebuilt 2026-09-10 to be template-driven
 * the same way Planning already is -- see lib/data/conducting-rows.ts
 * for the full writeup of why and what changed. Walks the meeting's own
 * `meeting_planned_elements`/`meeting_templates` (same fallback as
 * Planning for a meeting with none seeded) instead of a hand-written
 * fixed sequence, so per-meeting agenda customization and
 * `special_format` variations are automatically reflected here too --
 * no more separate hardcoded special-cases silently drifting out of
 * sync with what Planning actually supports.
 */
export async function readConductingRows(
  supabase: SupabaseClient,
  meetingId: string,
  reference?: { getWardName: () => Promise<string>; getHymnalIndex: () => Promise<HymnalIndexEntry[]> },
  options: { includeArchivedAnnouncements?: boolean } = {},
): Promise<ConductingScript | null> {
  const { data: meeting } = await supabase.from("meetings")
    .select("date, meeting_type_id, meeting_types!inner(name)")
    .eq("id", meetingId).eq("meeting_types.slug", "sacrament-meeting").maybeSingle();
  if (!meeting) return null;

  const relation: { name: string } | { name: string }[] | null = meeting.meeting_types;
  const meetingType = Array.isArray(relation) ? relation[0] : relation;
  const [plannedElements, roleAssignments, elementNotes, data, people, programItems, visitingAuthorities, announcementsByPlannedElement, wardName, hymnalIndex, genderRows] =
    await Promise.all([
      readPlannedElements(supabase, meetingId),
      readRoleAssignments(supabase, meetingId, "sacrament_assignments"),
      readElementNotes(supabase, meetingId),
      readSacramentPlanningData(supabase, meetingId),
      readActivePeople(supabase),
      readSacramentProgramItems(supabase, meetingId),
      readVisitingAuthorities(supabase, meetingId),
      readAnnouncementsByPlannedElement(supabase, meetingId, { includeArchived: options.includeArchivedAnnouncements }),
      reference?.getWardName() ?? supabase.from("ward_settings").select("ward_name").limit(1).maybeSingle()
        .then(({ data }) => data?.ward_name?.trim() || "Ward"),
      // Music Reference's own index, 2026-11-28 -- for turning every
      // hymn row (plus Intermediate Hymn, below) into a real link.
      reference?.getHymnalIndex() ?? supabase.from("hymnal_songs").select("songbook, number, title, url")
        .then(({ data }) => data ?? []),
      // A lean, scoped lookup (just id + gender), rather than widening
      // the shared readActivePeople(supabase)/PersonOption many unrelated call
      // sites across this app already depend on -- gender resolution
      // is only needed for a handful of Conducting's own pronoun
      // choices (New Members, Baptisms, single Callings/Releases).
      // Folded into this same wave instead of its own sequential await
      // after it -- it depends on nothing else fetched here.
      supabase.from("people").select("id, gender").then((r) => r.data),
    ]);
  const genderById = new Map(((genderRows ?? []) as { id: string; gender: string | null }[]).map((p) => [p.id, p.gender]));

  const templateElements =
    plannedElements.length > 0
      ? plannedElements
      : await readTemplateElements(supabase, meeting.meeting_type_id, data.planning?.special_format ?? "standard");

  const peopleById = new Map(people.map((p) => [p.id, p.name]));

  // Split at Closing Hymn/Prayer (or Announcements, when a block sits
  // immediately before one, 2026-10-11 -- see the identical comment in
  // app/meetings/[id]/planning/page.tsx for why), the exact same
  // boundary that page uses for the editable grid -- duplicated rather
  // than shared, since it's a handful of lines and the two call sites
  // are a Server Component and a data module.
  const elementsForGrid = templateElements.filter((el) => el.key !== "agenda_items");
  let closingIndex = elementsForGrid.findIndex((el) => el.key === "closing_hymn" || el.key === "closing_prayer");
  if (closingIndex > 0 && elementsForGrid[closingIndex - 1].key === "announcements") {
    closingIndex -= 1;
  }
  const openingElements = closingIndex !== -1 ? elementsForGrid.slice(0, closingIndex) : elementsForGrid;
  const closingElements = closingIndex !== -1 ? elementsForGrid.slice(closingIndex) : [];

  // "Title + last name" (2026-10-21) -- one batched lookup for every
  // elementKey/personId pair this script is about to render, covering
  // both person_role and person_and_text elements plus the Chorister/
  // Organist pair recognize_music resolves separately. See
  // getTitlePrefixesForAssignments (lib/data/person-display.ts).
  const titlePairs: { elementKey: string; personId: string }[] = [];
  for (const el of elementsForGrid) {
    if (el.key === "recognize_music") {
      for (const role of ["chorister", "organist"]) {
        const id = roleAssignments[role]?.assigned_to_id;
        if (id) titlePairs.push({ elementKey: role, personId: id });
      }
      continue;
    }
    if (el.resolution_kind === "person_role") {
      const id = roleAssignments[el.key]?.assigned_to_id;
      if (id) titlePairs.push({ elementKey: el.key, personId: id });
    } else if (el.resolution_kind === "person_and_text") {
      const id = elementNotes[el.key]?.person_id;
      if (id) titlePairs.push({ elementKey: el.key, personId: id });
    }
  }
  // Visiting Authorities get "title + FULL name" (2026-10-31, the
  // user's own explicit instruction -- see formatTitleFullName) via
  // this same batched lookup, not a separate call -- the
  // "visiting_authorities" elementKey already resolves to Stake
  // Presidency + High Council through fixedCallingNamesForKey.
  for (const va of visitingAuthorities) {
    if (va.personId) titlePairs.push({ elementKey: "visiting_authorities", personId: va.personId });
  }
  // sacramentOnly: true -- reads callings.sacrament_announcement_title
  // (falling back to title_prefix when unset), not title_prefix
  // directly, per the user's own 2026-11-29 request that this stay
  // independent of how the other three meeting types display titles.
  const titlePrefixByKey = await readTitlePrefixesForAssignments(supabase, "sacrament-meeting", titlePairs, true);

  const rowInputs = {
    roleAssignments,
    elementNotes,
    planning: data.planning,
    music: data.music,
    rabnm: data.rabnm,
    visitingAuthorities,
    announcementsByPlannedElement,
    peopleById,
    titlePrefixByKey,
    genderById,
    hymnalIndex,
  };

  // Welcome (2026-10-31, the user's own supplied script) -- the long
  // form (naming the Church by its full name) on the first Sunday of
  // the month, confirmed directly with the user; every Sacrament
  // Meeting date is already a Sunday, so day-of-month <= 7 is enough
  // to detect "first Sunday" without real day-of-week math.
  const dayOfMonth = Number(meeting.date.slice(8, 10));
  const isFirstSunday = Number.isFinite(dayOfMonth) && dayOfMonth <= 7;
  const welcomeWording = isFirstSunday
    ? `Welcome to the Sacrament Meeting for the ${wardName} Ward of The Church of Jesus Christ of Latter-day Saints.`
    : `Welcome to the Sacrament Meeting for the ${wardName} Ward.`;

  const rows: ConductingRow[] = [
    {
      id: "title",
      kind: "banner",
      label: "Title",
      value: null,
      wording: welcomeWording,
    },
    { id: "opening-section", kind: "section", label: "Opening", value: null, wording: null },
    ...buildConductingRows({ elements: openingElements, ...rowInputs }),
    { id: "teaching-program-section", kind: "section", label: "Teaching Program", value: null, wording: null },
    ...resolveProgramItems(programItems, data.music, data.speakersAdults, data.speakersYouth).map((item) =>
      programItemRow(item, peopleById, hymnalIndex)
    ),
    ...buildConductingRows({ elements: closingElements, ...rowInputs }),
  ];

  return {
    meetingTitle: meetingType?.name ?? "Sacrament Meeting",
    meetingDate: meeting.date,
    specialFormat: data.planning?.special_format ?? "standard",
    rows,
  };
}
