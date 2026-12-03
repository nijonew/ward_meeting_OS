"use server";

import { getAccessibleClasses, getTeachingAssignmentGrid, type TeachingGridRow } from "@/lib/data/teaching-assignments";
import { getSessionUser } from "@/lib/supabase/get-session-user";

/**
 * The read half of a teaching schedule grid, exposed as a Server Action
 * so TeachingGridForm can use it as a TanStack Query `queryFn`
 * (2026-12-02). Shared by `/youth-teaching-planning` and
 * `/adult-teaching-planning`, which render the same component.
 *
 * Re-checks that this account can actually reach the requested class --
 * `getAccessibleClasses` resolves the per-calling teaching scopes
 * (migration `104`) plus any individual `youth_class_teachers` row.
 * That check matters more here than on most of these grids: the class
 * name arrives as an argument, so without it any signed-in account
 * could read any class's schedule by asking for it.
 *
 * Deliberately does NOT run `sweepMeetingCancellations()` the way the
 * page does on entry -- that sweep writes (it inserts and updates
 * `teaching_assignments` rows to mark a cancelled second hour), and a
 * background revalidate should only ever read.
 */
export async function fetchTeachingRows(
  teachingClass: string,
  throughDateISO: string
): Promise<TeachingGridRow[]> {
  const { user, profile } = await getSessionUser();
  if (!user) return [];

  const accessible = await getAccessibleClasses(user.id, profile?.features, profile?.personId);
  if (!accessible.includes(teachingClass)) return [];

  const grid = await getTeachingAssignmentGrid(throughDateISO, teachingClass);
  return grid.rows;
}
