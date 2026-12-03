"use server";

import { getAssignmentGrid } from "@/lib/data/rotations";
import type { GridRow } from "@/lib/data/rotations";
import type { MeetingTypeSlug } from "@/lib/types";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";

/**
 * The read half of the applied-assignment grid on `/rotations`, exposed
 * as a Server Action so AssignmentGridForm can use it as a TanStack
 * Query `queryFn` (2026-12-02).
 *
 * Gated on the same `rotations` feature the page itself checks, and
 * returns empty rather than throwing when the caller isn't allowed, so
 * an unauthorized refetch degrades to an empty grid instead of an error
 * boundary.
 *
 * Only `rows` come back: the grid's `columns` are derived purely from
 * the meeting type (GRID_COLUMN_KEYS_BY_TYPE) and never change between
 * refetches, so the page keeps supplying those.
 */
export async function fetchAssignmentRows(
  meetingTypeSlug: MeetingTypeSlug,
  throughDateISO: string
): Promise<GridRow[]> {
  const { profile } = await getSessionUser();
  if (!hasFeature(profile, "rotations")) return [];

  const grid = await getAssignmentGrid(meetingTypeSlug, throughDateISO);
  return grid.rows;
}
