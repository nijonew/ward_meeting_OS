import type { ResolvedProgramItem } from "./sacrament-program-shared";
import type { ConductingRow } from "./conducting-rows";
import { resolveHymnUrl, type HymnalIndexEntry } from "./hymnal-shared";

/**
 * The Teaching Program half of the Conducting script: one row per
 * Speakers & Music item, in the meeting's own saved order.
 *
 * Split out of conducting-read.ts on 2026-12-10, when the speakers
 * stopped being bare names and became a flowing announcement whose
 * wording depends on where each speaker falls in the meeting. That
 * logic is pure -- it reads no database -- and it is the most
 * intricate thing in the Conducting view, so it lives apart from the
 * read layer where it can be exercised on its own.
 */

export interface SpeakerPosition {
  /** Index among every speaker in the meeting, 0-based. */
  overall: number;
  /** Index within this unbroken run of speakers, 0-based. A musical
   *  number or intermediate hymn between two speakers starts a new
   *  run, because a sentence cannot carry across one. */
  inRun: number;
  /** Nothing but a non-speaker follows in this run, so this line has
   *  to close its sentence rather than trail off. */
  lastInRun: boolean;
}

function isSpeakerKind(kind: ResolvedProgramItem["kind"]): boolean {
  return kind === "speaker" || kind === "youth_speaker";
}

/**
 * One speaker's fragment of the Teaching Program announcement, written
 * 2026-12-10 from the four lines the user marked on a real script:
 *
 *   We will first hear from Addelyn King...
 *   ...after whom we will be taught by Ashley Stainbrook.
 *   We will then be taught by Matthew Stainbrook...
 *   ...followed by our closing speaker Heidi Merritt. We will proceed
 *   to that point in the program.
 *
 * So speakers pair up: each even position within a run opens a
 * sentence, each odd position closes the one before it. The generalized
 * rule reproduces those four lines exactly, and the cases the user's
 * own example did not cover fall out of it sensibly:
 *
 * - An odd *total* leaves the final speaker opening a sentence with
 *   nobody to close it, so a last speaker in that position says a
 *   whole sentence ("We will then be taught by our closing speaker X.")
 *   rather than trailing off into nothing.
 * - A musical number or hymn between speakers breaks the run, since a
 *   sentence cannot continue across it. The speaker before the break
 *   closes their sentence; the one after starts a fresh one.
 * - A single speaker gets neither "first" nor "closing", both of which
 *   read oddly when there is only one.
 *
 * These three are judgment, not instruction -- the user's example was
 * four consecutive speakers. They are the kind of thing worth a second
 * look the first week a Primary program or a musical number lands
 * mid-programme.
 */
export function speakerWording(name: string, pos: SpeakerPosition, total: number): string {
  const proceed = " We will proceed to that point in the program.";
  const isLastOverall = pos.overall === total - 1;

  if (total === 1) return `We will hear from ${name}.${proceed}`;

  if (pos.inRun % 2 === 0) {
    const lead = pos.overall === 0 ? "We will first hear from" : "We will then be taught by";
    if (isLastOverall) return `${lead} our closing speaker ${name}.${proceed}`;
    if (pos.lastInRun) return `${lead} ${name}.`;
    return `${lead} ${name}…`;
  }

  if (isLastOverall) return `…followed by our closing speaker ${name}.${proceed}`;
  return `…after whom we will be taught by ${name}.`;
}

/** The Teaching Program block: every Speakers & Music item in the
 *  meeting's own saved order, then the page rule the user asked to
 *  keep below the closing speaker. */
export function teachingProgramRows(
  items: ResolvedProgramItem[],
  peopleById: Map<string, string>,
  hymnalIndex: HymnalIndexEntry[]
): ConductingRow[] {
  const positions = new Map<string, SpeakerPosition>();
  let overall = 0;
  let inRun = 0;
  for (let i = 0; i < items.length; i++) {
    if (!isSpeakerKind(items[i].kind)) {
      inRun = 0;
      continue;
    }
    const next = items[i + 1];
    positions.set(items[i].id, { overall, inRun, lastInRun: !next || !isSpeakerKind(next.kind) });
    overall += 1;
    inRun += 1;
  }

  const rows = items.map((item) => programItemRow(item, peopleById, hymnalIndex, positions.get(item.id), overall));
  if (rows.length > 0) {
    rows.push({ id: "teaching-program-divider", kind: "divider", label: "", value: null, wording: null });
  }
  return rows;
}

function programItemRow(
  item: ResolvedProgramItem,
  peopleById: Map<string, string>,
  hymnalIndex: HymnalIndexEntry[],
  speakerPosition?: SpeakerPosition,
  totalSpeakers = 0
): ConductingRow {
  switch (item.kind) {
    case "speaker":
    case "youth_speaker": {
      const name = item.personId ? peopleById.get(item.personId) ?? "(not entered)" : item.guestName || "(not entered)";
      return {
        id: item.id,
        kind: "field",
        label: item.label,
        value: name,
        // A bare name until 2026-12-10, when the user rewrote these
        // four lines into one flowing announcement -- see
        // speakerWording.
        wording: speakerPosition ? speakerWording(name, speakerPosition, totalSpeakers) : null,
      };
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
