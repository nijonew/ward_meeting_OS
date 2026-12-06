import { normalizeMusicType, type MusicTypeValue } from "./sacrament-constants";
import type { PersonOption } from "./people";

export interface ParsedMusicRow {
  raw: string;
  dateText: string;
  dateIso: string | null;
  type: MusicTypeValue | null;
  typeText: string;
  hymnNumber: string | null;
  pieceName: string | null;
  performerText: string | null;
  matchedIndividualId: string | null;
  matchedIndividualName: string | null;
  groupName: string | null;
  accompanistText: string | null;
  matchedAccompanistId: string | null;
  matchedAccompanistName: string | null;
  errors: string[];
}

function parseDateLoose(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // yyyy-mm-dd, already ISO
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const date = new Date(`${trimmed}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === trimmed ? trimmed : null;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  // Build the ISO date from local parts to avoid timezone shifting the day.
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function findPersonMatch(text: string, people: PersonOption[]): PersonOption | null {
  const cleaned = text.trim().toLowerCase();
  if (!cleaned) return null;
  return people.find((p) => p.name.trim().toLowerCase() === cleaned) ?? null;
}

function splitRow(row: string): string[] {
  // Prefer tabs (spreadsheet paste); fall back to commas if no tabs found.
  return row.includes("\t") ? row.split("\t") : row.split(",");
}

export function parseBulkMusicText(text: string, people: PersonOption[]): ParsedMusicRow[] {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  // Recognize a date column header without silently skipping an invalid first row.
  const firstCells = splitRow(lines[0]);
  const startIndex = /^(?:meeting )?date$/i.test(firstCells[0]?.trim() ?? "") ? 1 : 0;

  return lines.slice(startIndex).map((line) => {
    const cells = splitRow(line).map((c) => c.trim());
    const [dateText = "", typeText = "", hymnText = "", pieceName = "", performerText = "", groupText = "", accompanistText = ""] =
      cells;

    const errors: string[] = [];

    const dateIso = parseDateLoose(dateText);
    if (!dateIso) errors.push("Unrecognized date");

    const type = typeText ? normalizeMusicType(typeText) : null;
    if (typeText && !type) errors.push(`Unrecognized type "${typeText}"`);
    if (!typeText) errors.push("Missing type");

    // A free-text identifier now, not a validated integer (2026-10-03)
    // -- "C20" means Children's Songbook #20, anything else matches
    // across the 1985 Hymnal and Hymns for Home and Church (see
    // lib/data/hymnal-shared.ts). No format to validate against here;
    // a number that matches nothing in Music Reference just leaves the
    // title blank at save time rather than erroring out the row.
    const hymnNumber = hymnText.trim() || null;

    const performerMatch = performerText ? findPersonMatch(performerText, people) : null;
    const accompanistMatch = accompanistText ? findPersonMatch(accompanistText, people) : null;

    return {
      raw: line,
      dateText,
      dateIso,
      type,
      typeText,
      hymnNumber,
      pieceName: pieceName || null,
      performerText: performerText || null,
      matchedIndividualId: performerMatch?.id ?? null,
      matchedIndividualName: performerMatch?.name ?? null,
      groupName: groupText || null,
      accompanistText: accompanistText || null,
      matchedAccompanistId: accompanistMatch?.id ?? null,
      matchedAccompanistName: accompanistMatch?.name ?? null,
      errors,
    };
  });
}
