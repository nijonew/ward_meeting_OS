import { redirect } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import { getCallingOptions } from "@/lib/data/calling-planning";
import { getFeatureCatalogByCategory, getCallingIdsForFeature } from "@/lib/data/calling-features";
import { FeatureCallingsForm } from "@/components/admin/FeatureCallingsForm";

/**
 * The inverse of `/admin/calling-features` (2026-11-28, the user's own
 * request): that page picks a calling and shows every feature as a
 * checkbox; this one picks a FEATURE and shows every calling as a
 * checkbox instead. Same `calling_features` table, same
 * `table_admin_callings` gate -- "I want these two ways to see the
 * same info from the same tables. No new tables should be needed in
 * the DB." See `FeatureCallingsForm.tsx` for the save/import mechanics,
 * which mirror `CallingFeaturesForm.tsx`'s own almost exactly.
 */
export default async function FeatureCallingsPage({
  searchParams,
}: {
  searchParams: Promise<{ feature?: string }>;
}) {
  const { user, profile } = await getSessionUser();
  if (!user) redirect("/login");

  if (!hasFeature(profile, "table_admin_callings")) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl flex-col px-6 py-12 sm:px-8">
        <AppHeader tag="Feature Callings" />
        <p className="mt-10 text-ink-muted">Your account doesn&rsquo;t have access to assign calling features.</p>
      </main>
    );
  }

  const { feature: featureKey } = await searchParams;
  const [callingOptions, categories] = await Promise.all([getCallingOptions(), getFeatureCatalogByCategory()]);

  const allFeatures = categories.flatMap((cat) => cat.features);
  const selectedFeature = featureKey ? allFeatures.find((f) => f.key === featureKey) : undefined;
  const grantedCallingIds = selectedFeature ? await getCallingIdsForFeature(selectedFeature.key) : null;

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-6 py-12 sm:px-8">
      <AppHeader tag="Feature Callings" />

      <section className="mt-4">
        <Link href="/admin" className="text-xs text-ink-muted hover:text-ink">
          &larr; All tables
        </Link>
        <h1 className="rise-in mt-2 font-display text-3xl leading-tight sm:text-4xl">Feature Callings</h1>
      </section>

      <form method="get" className="flex flex-wrap items-center gap-3 rounded border border-rule bg-surface p-4">
        <label className="text-xs text-ink-muted">
          Feature
          <select
            name="feature"
            defaultValue={selectedFeature?.key ?? ""}
            className="ml-2 min-w-[18rem] rounded border border-rule bg-paper px-2 py-1.5 text-sm text-ink"
          >
            <option value="" disabled>
              Choose a feature&hellip;
            </option>
            {categories.map((cat) => (
              <optgroup key={cat.category} label={cat.category}>
                {cat.features.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded border border-rule px-3 py-1.5 text-xs text-ink hover:bg-ink/5">
          Load
        </button>
      </form>

      {selectedFeature && grantedCallingIds ? (
        <FeatureCallingsForm
          key={selectedFeature.key}
          featureKey={selectedFeature.key}
          featureLabel={selectedFeature.label}
          callingOptions={callingOptions}
          grantedCallingIds={grantedCallingIds}
          otherFeatures={allFeatures.filter((f) => f.key !== selectedFeature.key)}
        />
      ) : featureKey ? (
        <p className="text-sm text-ink-muted">That feature couldn&rsquo;t be found.</p>
      ) : (
        <p className="text-sm text-ink-muted">Choose a feature above to see and edit which callings have it.</p>
      )}
    </main>
  );
}
