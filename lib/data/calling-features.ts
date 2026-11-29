import { createClient } from "@/lib/supabase/server";
import { unstable_cache } from "next/cache";
import { createCacheableClient } from "@/lib/supabase/cacheable-client";
import type { Feature } from "@/lib/supabase/get-session-user";

export interface FeatureCatalogItem {
  key: Feature;
  label: string;
}

export interface FeatureCategory {
  category: string;
  features: FeatureCatalogItem[];
}

/**
 * Fixed display order for categories -- the `features` table
 * (migration `060`) has no separate category-ordering column, only a
 * per-feature `sort_order` within its own category, so this preserves
 * the order the user actually specified the feature list in rather
 * than falling back to alphabetical (which would put "Bishopric
 * Meeting" before "Sacrament Meeting", the wrong way around).
 */
const CATEGORY_ORDER = [
  "Sacrament Meeting",
  "Bishopric Meeting",
  "Ward Council",
  "Youth Council",
  "Tools",
  "Teaching Schedules",
  "Table Admin",
];

/**
 * Hidden from both checklist UIs (`/admin/calling-features`,
 * `/admin/feature-callings`), 2026-11-29 -- "'Template Creation' is
 * now implied by 'Planning' in meeting sections. It can be hidden as
 * a feature to give access via checkbox" (the user's own request,
 * right after `requireTemplateFeature`/`/meetings/[id]/template`'s
 * own gate started accepting `<type>_planning` as an alternate path to
 * the same agenda-editor access -- see that fix's own doc comment).
 *
 * **Still a real, functioning feature, same "hide, don't delete"
 * precedent as the six stale admin tools (2026-11-28)** -- never
 * dropped from the `Feature` union or the `features` catalog, so a
 * calling that already holds one of these four keeps it exactly as
 * before; this only stops it from being independently granted or
 * revoked through either checklist going forward. `getVisibleFeatureKeys`
 * below is what actually protects an existing grant from this: both
 * `saveCallingFeatures`/`saveFeatureCallings` scope their own add/
 * remove diff to this visible set, so a hidden feature's existing
 * row can never be silently stripped just because no checkbox for it
 * was ever rendered on the submitted form.
 */
const HIDDEN_FEATURE_KEYS = new Set<string>([
  "sacrament_template",
  "bishopric_meeting_template",
  "ward_council_template",
  "youth_council_template",
  // Added 2026-11-29, the user's own follow-up: "All hidden features
  // can also be removed from dropdowns on feature callings" --
  // generalizing the rule to every feature already hidden somewhere
  // else in the nav/admin index, not just the four above. Ward Events
  // (just hidden from /admin's own index, app/admin/page.tsx's
  // HIDDEN_TABLES) plus the four stale admin tools hidden from that
  // same index on 2026-11-28 (admin_select_options/meeting_element_notes/
  // speaker_prayer_history_import/youth_class_teachers). "Assign
  // Callings" (/admin/person-callings, hidden the same day via
  // HIDE_ASSIGN_CALLINGS_LINK) has no feature of its own to add here --
  // it shares table_admin_callings with Calling Features/Feature
  // Callings/the raw Callings grid, which obviously can't be hidden
  // from the very checklist that uses it.
  "ward_event_planning",
  "table_admin_ward_events",
  "table_admin_admin_select_options",
  "table_admin_meeting_element_notes",
  "table_admin_speaker_prayer_history_import",
  "table_admin_youth_class_teachers",
]);

/**
 * The full ~58-feature catalog, grouped by category in the fixed
 * display order above and sorted by each feature's own `sort_order`
 * within its category -- feeds the Calling Features checklist
 * (`/admin/calling-features`). Read-only reference data; the catalog
 * itself is edited by adding a migration, not through the app.
 *
 * **Wrapped in `unstable_cache`, 2026-11-14 pre-launch performance
 * pass** -- this table changes only when a migration adds a brand-new
 * feature, essentially never on its own, so there's no reason to
 * query it fresh every time an admin opens the Calling Features page.
 * A 5-minute cross-request cache is plenty -- a newly-added feature
 * showing up a few minutes late the first time this page is opened
 * after a migration is a non-issue. Deliberately NOT applied to
 * `getCallingFeatureKeys` below -- that one reflects which features a
 * SPECIFIC calling currently holds, which this app's own admin tools
 * change routinely, and showing a stale pre-checked state for 5
 * minutes after a real save would be a genuine correctness regression.
 */
const fetchFeatureCatalogRows = unstable_cache(
  async (): Promise<{ key: string; label: string; category: string }[]> => {
    const supabase = createCacheableClient();
    const { data, error } = await supabase
      .from("features")
      .select("key, label, category, sort_order")
      .order("sort_order");
    return error || !data ? [] : (data as { key: string; label: string; category: string }[]);
  },
  ["feature-catalog"],
  { revalidate: 300 },
);

export async function getFeatureCatalogByCategory(): Promise<FeatureCategory[]> {
  const data = await fetchFeatureCatalogRows();

  const byCategory = new Map<string, FeatureCatalogItem[]>();
  for (const row of data) {
    if (HIDDEN_FEATURE_KEYS.has(row.key)) continue;
    const list = byCategory.get(row.category) ?? [];
    list.push({ key: row.key as Feature, label: row.label });
    byCategory.set(row.category, list);
  }

  const ordered: FeatureCategory[] = [];
  for (const category of CATEGORY_ORDER) {
    const features = byCategory.get(category);
    if (features) ordered.push({ category, features });
  }
  // Any category not in the fixed list above (shouldn't happen, but a
  // future feature added without updating CATEGORY_ORDER should still
  // show up somewhere rather than silently vanishing from the page).
  for (const [category, features] of byCategory) {
    if (!CATEGORY_ORDER.includes(category)) ordered.push({ category, features });
  }

  return ordered;
}

/**
 * Every feature key the checklist UIs can actually render a checkbox
 * for -- every real catalog key except the hidden ones above. Used by
 * `saveCallingFeatures`/`saveFeatureCallings` (2026-11-29) to scope
 * their own add/remove diff: a feature not in this set is never
 * eligible to be added OR removed through either save action,
 * regardless of what the submitted form data says, so a hidden
 * feature's existing grant can't be silently stripped just because no
 * checkbox for it was ever on screen.
 */
export async function getVisibleFeatureKeys(): Promise<Set<string>> {
  const data = await fetchFeatureCatalogRows();
  return new Set(data.filter((row) => !HIDDEN_FEATURE_KEYS.has(row.key)).map((row) => row.key));
}

/** Which features a specific calling currently grants -- the
 *  checklist's pre-checked state. */
export async function getCallingFeatureKeys(callingId: string): Promise<Set<string>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("calling_features")
    .select("feature_key")
    .eq("calling_id", callingId);

  return error || !data ? new Set() : new Set(data.map((r) => r.feature_key as string));
}

/** Which callings currently hold a specific feature -- the inverse of
 *  `getCallingFeatureKeys` above, for the "Feature Callings" page
 *  (2026-11-28, the user's own request: "a dropdown that allows a
 *  feature to be selected and loaded and then all callings listed
 *  below with check boxes"). Same `calling_features` table, just
 *  queried the other way around -- no new table needed, per the
 *  user's own explicit requirement. */
export async function getCallingIdsForFeature(featureKey: string): Promise<Set<string>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("calling_features")
    .select("calling_id")
    .eq("feature_key", featureKey);

  return error || !data ? new Set() : new Set(data.map((r) => r.calling_id as string));
}
