import type { SupabaseClient } from "@supabase/supabase-js";
import { readTemplateElements, readPlannedElements, readRoleAssignments } from "./meeting-elements-read";
import { readElementNotes } from "./meeting-element-notes-read";
import { readSacramentPlanningData } from "./sacrament-planning-read";
import { readActivePeople } from "./people-read";
import { readSacramentProgramItems } from "./sacrament-program-read";
import { resolveProgramItems } from "./sacrament-program-shared";
import { teachingProgramRows } from "./conducting-program-rows";
import { readVisitingAuthorities } from "./visiting-authorities-read";
import { readAnnouncementsByPlannedElement } from "./sacrament-announcements-read";
import { buildConductingRows, type ConductingRow } from "./conducting-rows";
import { readTitlePrefixesForAssignments } from "./person-display-data";
import { type HymnalIndexEntry } from "./hymnal-shared";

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

  // Welcome (2026-10-31, the user's own supplied script; **one form
  // since 2026-12-10**). This used to have a long form naming the
  // Church in full on the first Sunday of the month and a short form
  // otherwise. The user then annotated a non-first-Sunday script with
  // "add 'of the Church of Jesus Christ of Latter Day Saints'" --
  // which is exactly what the long form already said, so the two forms
  // collapsed into one and the first-Sunday branch went with them.
  // Flagged to the user rather than silently dropped, since the
  // distinction had been their own explicit choice six weeks earlier.
  const welcomeWording = `Welcome to the Sacrament Meeting for the ${wardName} Ward of The Church of Jesus Christ of Latter-day Saints.`;

  // The four section headings (Opening, Administration of the
  // Sacrament, Teaching Program, Closing) are gone as of 2026-12-10 --
  // every one marked "this can be deleted". The rules the user did
  // want are emitted as `divider` rows from where they belong in the
  // script: after the opening prayer and around the administration of
  // the sacrament (both in buildConductingRows), and after the last
  // speaker (here, since only this function knows where the Teaching
  // Program ends).
  const resolvedProgramItems = resolveProgramItems(
    programItems,
    data.music,
    data.speakersAdults,
    data.speakersYouth
  );

  const rows: ConductingRow[] = [
    {
      id: "title",
      kind: "banner",
      label: "Title",
      value: null,
      wording: welcomeWording,
    },
    ...buildConductingRows({ elements: openingElements, ...rowInputs }),
    ...teachingProgramRows(resolvedProgramItems, peopleById, hymnalIndex),
    ...buildConductingRows({ elements: closingElements, ...rowInputs }),
  ];

  return {
    meetingTitle: meetingType?.name ?? "Sacrament Meeting",
    meetingDate: meeting.date,
    specialFormat: data.planning?.special_format ?? "standard",
    rows,
  };
}
