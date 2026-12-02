"use server";

import { getClassActivityGrid, type ClassActivityRow } from "@/lib/data/class-activities";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";

/**
 * The read half of the per-class activity grid, exposed as a Server
 * Action so ClassActivityGridForm can use it as a TanStack Query
 * `queryFn` (2026-12-02).
 *
 * Gated on the same `youth_activity_planning` feature the page checks.
 *
 * `skipSweeps` is deliberate: `getClassActivityGrid` normally runs
 * `runYouthActivitySweeps()` itself, and those sweeps WRITE -- they
 * create `youth_activities` rows (including the "TBD" placeholder fill)
 * and flip cancellation flags. The page's own server render already ran
 * them on entry, so re-running them on every background revalidate, and
 * on every window focus, would turn an ordinary refresh into repeated
 * writes against real ward data.
 */
export async function fetchClassActivityRows(
  className: string,
  throughDateISO: string
): Promise<ClassActivityRow[]> {
  const { profile } = await getSessionUser();
  if (!hasFeature(profile, "youth_activity_planning")) return [];

  return getClassActivityGrid(className, throughDateISO, { skipSweeps: true });
}
