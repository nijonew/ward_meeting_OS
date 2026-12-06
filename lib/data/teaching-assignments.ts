import { createClient } from "@/lib/supabase/server";
import { readTeachingGrids } from "./teaching-grid-read";
import type { Feature } from "@/lib/supabase/session-user";
import { readAccessibleClasses, readTaughtClassesForUser } from "./teaching-permissions";

/**
 * The 6 real YM/YW classes -- excludes the "Combined ..." pseudo-values
 * in YOUTH_ACTIVITY_GROUPS, which describe attendee scope for a combined
 * activity, not an actual class with its own Sunday lesson. Derived
 * rather than duplicated so a future class rename (like the mid-2026 YW
 * rename) only has to happen in one place.
 */
export * from "./teaching-permissions";

export { FIFTH_SUNDAY_TEACHER, FIFTH_SUNDAY_TOPIC, type TeachingGridRow, type TeachingGrid } from "./teaching-grid-read";

export async function getTeachingAssignmentGrid(through: string, teachingClass: string) {
  const [grid] = await readTeachingGrids(await createClient(), through, [teachingClass]);
  return grid;
}

/**
 * Which class(es) a signed-in account may view/edit on
 * /youth-teaching-planning -- resolves auth user -> people row (via
 * people.profile_id) -> youth_class_teachers rows -> class names. Mirrors
 * getVisibleMeetingTypesForUser's exact shape (lib/data/meeting-type-access.ts),
 * including its same optional `personId` short-circuit (2026-11-14
 * performance pass) -- pass `profile.personId` from an already-resolved
 * getSessionUser() to skip the `people` lookup below entirely.
 * Returns an empty list for an account with no matched `people` row, or
 * one with no assignments yet -- callers should treat that as "no
 * classes," not an error.
 */
export async function getTaughtClassesForUser(userId: string, personId?: string | null) {
  return readTaughtClassesForUser(await createClient(), userId, personId);
}

export async function getAccessibleClasses(userId: string, features?: Set<Feature>, personId?: string | null) {
  return readAccessibleClasses(await createClient(), userId, features, personId);
}
