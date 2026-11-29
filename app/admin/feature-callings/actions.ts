"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import { getVisibleFeatureKeys } from "@/lib/data/calling-features";

type ActionResult = { error?: string; success?: boolean };

/**
 * Looks up which callings currently hold a DIFFERENT feature, for the
 * checklist's own "Import callings from another feature" control --
 * the exact mirror of `getCallingFeatureKeysForImport`
 * (`app/admin/calling-features/actions.ts`), just swapped which column
 * is fixed vs. varying on the same `calling_features` table.
 * Read-only -- the real write still waits for Save Changes.
 */
export async function getCallingIdsForImport(sourceFeatureKey: string): Promise<{ ids?: string[]; error?: string }> {
  const { profile } = await getSessionUser();
  if (!hasFeature(profile, "table_admin_callings")) return { error: "Not authorized." };
  if (!sourceFeatureKey) return { error: "Choose a feature to import from." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("calling_features").select("calling_id").eq("feature_key", sourceFeatureKey);
  if (error) return { error: error.message };

  return { ids: (data ?? []).map((r) => r.calling_id as string) };
}

/**
 * Saves one feature's complete set of granted callings in a single
 * submit -- the exact mirror of `saveCallingFeatures`
 * (`app/admin/calling-features/actions.ts`), writing to the identical
 * `calling_features` table, just keyed the other way around
 * (`feature_key` fixed, `calling_id` varying) -- the user's own
 * request: "I want these two ways to see the same info from the same
 * tables. No new tables should be needed in the DB." Same diff-only
 * approach: only inserts/deletes rows that actually changed, so a
 * save can't leave the feature with a momentarily-empty calling list
 * partway through.
 *
 * **Re-checks `getVisibleFeatureKeys()`, 2026-11-29** -- the page's
 * own feature dropdown can no longer select a hidden feature like
 * `<type>_template` (see that function's own doc comment), but this
 * rejects a crafted POST naming one directly too, rather than letting
 * it rewrite that feature's entire calling list through a page that
 * was never meant to expose it.
 */
export async function saveFeatureCallings(_prevState: ActionResult, formData: FormData): Promise<ActionResult> {
  const { profile } = await getSessionUser();
  if (!hasFeature(profile, "table_admin_callings")) return { error: "Not authorized." };

  const featureKey = String(formData.get("feature_key") ?? "");
  if (!featureKey) return { error: "Missing feature." };
  if (!(await getVisibleFeatureKeys()).has(featureKey)) return { error: "This feature can't be managed here." };

  const supabase = await createClient();

  const checked = new Set(formData.getAll("calling").map(String));

  const { data: existingRows, error: fetchError } = await supabase
    .from("calling_features")
    .select("calling_id")
    .eq("feature_key", featureKey);

  if (fetchError) return { error: fetchError.message };

  const existing = new Set((existingRows ?? []).map((r) => r.calling_id as string));

  const toAdd = Array.from(checked).filter((id) => !existing.has(id));
  const toRemove = Array.from(existing).filter((id) => !checked.has(id));

  if (toAdd.length > 0) {
    const { error } = await supabase
      .from("calling_features")
      .insert(toAdd.map((calling_id) => ({ calling_id, feature_key: featureKey })));
    if (error) return { error: error.message };
  }

  if (toRemove.length > 0) {
    const { error } = await supabase
      .from("calling_features")
      .delete()
      .eq("feature_key", featureKey)
      .in("calling_id", toRemove);
    if (error) return { error: error.message };
  }

  revalidatePath("/admin/feature-callings");
  // Calling Features' own checklist reads from this same table --
  // keep it from showing a stale pre-checked state if someone has
  // both pages open at once.
  revalidatePath("/admin/calling-features");
  return { success: true };
}
