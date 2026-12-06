"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { generateCombinedYouthActivities } from "@/lib/data/youth-activity-schedule";
import * as service from "@/lib/data/youth-activity-write";
import type { CombinedActivitySource } from "@/lib/data/youth-activity-write";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";

export type ActionResult = { success: true } | { error: string };

/** Every page that actually lists activities -- revalidated together
 *  since both actions below can add a row of any group. Moved here
 *  (2026-10-11) once Add Activity/Generate relocated to their own
 *  Manage page, which shows none of this data itself. */
function revalidateActivityListings() {
  revalidatePath("/youth-activities/upcoming");
  revalidatePath("/youth-activities/combined-ym");
  revalidatePath("/youth-activities/combined-ym-yw");
  revalidatePath("/youth-activities/combined-yw");
  revalidatePath("/events");
}

// None of these had a server-side check at all before this (2026-10-04,
// found while converting the page's own gate to the granular-features
// model) -- only the page's own gate kept the controls out of a
// non-admin's view.
async function requireYouthActivityPlanningFeature(): Promise<{ error: string } | null> {
  const { profile } = await getSessionUser();
  if (!hasFeature(profile, "youth_activity_planning")) return { error: "Not authorized." };
  return null;
}

export async function addYouthActivity(formData: FormData): Promise<ActionResult> {
  const denied = await requireYouthActivityPlanningFeature();
  if (denied) return denied;
  const result = await service.addYouthActivity(await createClient(), formData);
  revalidatePath("/youth-activities/manage/classes");
  revalidateActivityListings();
  return result;
}

export async function generateYouthActivities(
  _prevState: unknown,
  formData: FormData
): Promise<{ error?: string; created?: number; skippedExisting?: number }> {
  const denied = await requireYouthActivityPlanningFeature();
  if (denied) return denied;

  const throughDate = String(formData.get("through_date") ?? "");
  if (!throughDate) return { error: "Choose an end date." };

  const result = await generateCombinedYouthActivities(throughDate);
  if ("error" in result) return { error: result.error };

  revalidateActivityListings();
  return { created: result.created, skippedExisting: result.skippedExisting };
}

export type { CombinedActivitySource } from "@/lib/data/youth-activity-write";


/**
 * "I also want to have a button to command that the combined activity
 * overwrite the activity on the same date of the appropriate groups
 * (all YM/YW for combined YM/YW, only the YW for combined YW, only the
 * YM for combined YM)" -- the user's own request, 2026-10-11. Copies a
 * Combined activity's content (title/time/location/category/leads/
 * notes) onto each attending class's own individual row for that same
 * date -- creating it if none exists yet, overwriting it if one does.
 * Deliberately does NOT copy `planning_group` (a combined-only concept
 * -- an individual class's own activity has no one else to name as
 * responsible) or the confirmed/cancelled lifecycle flags (left as
 * whatever they already were, or their defaults for a newly-created
 * row, so a class's own planning state stays independently
 * manageable after the copy).
 *
 * Shared between `pushCombinedActivityToClasses` (the manual
 * "Overwrite" button), `addYouthActivity` (auto-overwrite at creation
 * time, 2026-10-16), and `saveActivityGrid`/`saveClassActivityGrid`
 * (auto-overwrite on every edit too, 2026-11-04 -- see each call
 * site's own comment) so none of the four can drift apart. A no-op,
 * returning success immediately, when `source.group_name` isn't one
 * of the three Combined values -- callers that need to treat that as a
 * real error (the manual button should never actually hit this case,
 * but stays defensive) check for it themselves before calling in.
 *
 * This is a "stamp a copy out to each class" action, distinct from
 * `getClassActivityGrid`'s own live fallback display (a class with no
 * individual row yet already shows the Combined row's content there
 * automatically) -- after this runs, each target class has a real row
 * of its own, so further edits from its own page only affect that one
 * class, not the shared Combined row or any other class's copy.
 */
export async function overwriteClassesFromCombined(supabase: Awaited<ReturnType<typeof createClient>>, source: CombinedActivitySource) {
  return service.overwriteClassesFromCombined(supabase, source);
}

/**
 * Delete a youth activity outright -- removed entirely, not hidden
 * like Cancel (`youth_activities.cancelled`, a separate, unrelated
 * flag this action never touches). Re-added 2026-10-16: the user's
 * own report, "I am not seeing where I have the ability to delete a
 * youth activity whether it is combined or not" -- "All Activities"
 * (the one page that ever had a per-row Delete) was removed outright
 * on 2026-10-11 in favor of Table Admin's own generic grid as the
 * fallback, which still works today but turned out to be the *only*
 * way to delete one, with nothing on any of the dedicated Youth
 * Activities pages themselves. No FK anywhere in this schema
 * references a `youth_activities` row by id, so a plain delete needs
 * no cascade cleanup first. Wired into `ActivitiesTable`'s own Delete
 * column on the three Combined-group pages -- not Upcoming Activities,
 * which stays deliberately read-only.
 */
export async function deleteYouthActivity(activityId: string): Promise<ActionResult> {
  const denied = await requireYouthActivityPlanningFeature();
  if (denied) return denied;
  const result = await service.deleteYouthActivity(await createClient(), activityId);
  revalidatePath("/youth-activities/manage/classes");
  revalidateActivityListings();
  return result;
}

export async function pushCombinedActivityToClasses(activityId: string): Promise<ActionResult> {
  const denied = await requireYouthActivityPlanningFeature();
  if (denied) return denied;
  const result = await service.pushCombinedActivityToClasses(await createClient(), activityId);
  revalidatePath("/youth-activities/manage/classes");
  revalidateActivityListings();
  return result;
}

/**
 * Inline edit for the Combined-group pages' own grid (2026-10-11, the
 * user's own request: "I want to be able to modify combined
 * activities. I also want to see which group is in charge of the
 * activity") -- the second half of that request (seeing `planning_group`)
 * is a plain new column on `ActivitiesTable` itself, no action needed;
 * this is the "modify" half. Field names are "<id>::<column>", same
 * convention as every other grid's own save action, but simpler than
 * `saveClassActivityGrid`'s (date, group_name) keying -- every row
 * rendered on a Combined-group page is already a real `youth_activities`
 * row with a real id (unlike the per-class grid, which can render a
 * synthetic/fallback line for an unplanned week), so there's no lookup
 * step needed before updating.
 *
 * **Gained `confirmed`, 2026-10-17** (the user's own report: "I have
 * inconsistency about what is marked as tentative and what isn't... I
 * can't see where we make something tentative vs confirmed") -- same
 * hidden-"false"-before-the-real-checkbox convention
 * `saveClassActivityGrid` already uses for this exact column.
 *
 * **Every save here also re-pushes to the classes it covers, 2026-11-04**
 * (diagnosing a Young Women president's report that she couldn't
 * change an already-entered activity: "How are those changes pushed to
 * the listings for each group when a change is made?" -- the honest
 * answer, until this fix, was "they aren't, unless you also click
 * Overwrite"). Editing a Combined activity's content directly in this
 * grid used to only update the one shared `youth_activities` row --
 * any class that already had its own individual copy (stamped out at
 * creation time, or by a prior manual Overwrite click) stayed exactly
 * as it was, silently out of sync with the edit. Per the user's own
 * priority rule ("the combined young women/young men is the next
 * highest priority... it either overwrites the activities already
 * entered... or writes an activity"), a Combined row's priority should
 * hold for every write to it, not just its first one -- so every save
 * now re-runs `overwriteClassesFromCombined` for each edited row that's
 * actually a Combined one, the same push `addYouthActivity`/the manual
 * "Overwrite" button already do. The manual button itself stays --
 * still useful to force a re-push with no field actually changing (e.g.
 * after a direct Table Admin edit, which bypasses this action
 * entirely).
 *
 * **Skips unchanged rows, 2026-11-22** -- the same bug class
 * `saveCallingPlanningGrid` was fixed for (2026-11-21, see that
 * function's own doc comment): this grid has no per-row dirty tracking
 * either, so every visible row on the page -- touched or not -- is
 * always present in `formData` on every submit. Rows are now compared
 * against what's already stored first; only the ones that actually
 * differ get written (still concurrently) or re-pushed to their
 * attending classes, so editing one row no longer re-writes (and, for
 * a Combined row, re-pushes) every other row on the page too.
 */
export async function saveActivityGrid(_prevState: { error?: string; success?: boolean }, formData: FormData): Promise<{ error?: string; success?: boolean }> {
  const denied = await requireYouthActivityPlanningFeature();
  if (denied) return denied;
  const result = await service.saveActivityGrid(await createClient(), formData);
  revalidatePath("/youth-activities/manage/classes");
  revalidateActivityListings();
  return result;
}