import { addYouthActivity, deleteYouthActivity, pushCombinedActivityToClasses, saveActivityGrid } from "@/app/youth-activities/actions";
import { fetchActivitiesForView } from "@/app/youth-activities/query-actions";
import { redirect } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { VerificationRequiredNotice } from "@/components/VerificationRequiredNotice";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import { getActivitiesForView } from "@/lib/data/activity-views";
import { ActivitiesTable } from "@/components/youth-activities/ActivitiesTable";
import { AddActivityForm } from "@/components/youth-activities/AddActivityForm";

// Mountain Time, not the server's own UTC clock (2026-10-20 bugfix) --
/** Mostly read-only, pre-filtered to `group_name = "Combined YM/YW"` --
 *  see /youth-activities/upcoming's own comment for the shared design
 *  (same ActivitiesTable component, same one real `youth_activities`
 *  table, no Group column since every row here already shares one).
 *  Gained an Add Activity form, a per-row Overwrite button, inline
 *  editing, and an "In Charge" (planning_group) column (2026-10-11,
 *  the user's own requests), all `youth_activity_planning`-gated --
 *  see ActivitiesTable's own comment for the latter two.
 *  `?readonly=1` (2026-10-12) forces all of that off regardless of
 *  feature -- set when reached via the landing page's "This week"
 *  tile, same convention as /dashboard. */
export default async function CombinedYmYwActivitiesPage({
  searchParams,
}: {
  searchParams: Promise<{ readonly?: string }>;
}) {
  const { user, profile } = await getSessionUser();
  if (!user) redirect("/login");
  // 2026-11-25 -- same verification gap fix as /youth-activities itself.
  if (!profile?.isLinked) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl flex-col px-6 py-12 sm:px-8">
        <AppHeader tag="Combined YM/YW Activities" />
        <VerificationRequiredNotice />
      </main>
    );
  }
  const { readonly: rawReadOnly } = await searchParams;
  const canManage = hasFeature(profile, "youth_activity_planning") && rawReadOnly !== "1";

  // Resolved by lib/data/activity-views.ts, which ActivitiesTable's own
  // refetch action also calls -- one implementation of this view, so the
  // two can't drift apart.
  const activities = await getActivitiesForView("combined-ym-yw");

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-6 py-12 sm:px-8">
      <AppHeader tag="Combined YM/YW Activities" />

      <section className="mt-4">
        <Link href="/youth-activity-planning" className="text-xs text-ink-muted hover:text-ink">
          &larr; Youth Activity Planning
        </Link>
        <h1 className="rise-in mt-2 font-display text-3xl leading-tight sm:text-4xl">
          Combined Young Men & Young Women Activities
        </h1>
      </section>

      {canManage && <AddActivityForm add={addYouthActivity} groupName="Combined YM/YW" />}

      <div className="rounded border border-rule bg-surface p-6">
        <ActivitiesTable actions={{
            fetch: fetchActivitiesForView,
            add: addYouthActivity,
            remove: deleteYouthActivity,
            push: pushCombinedActivityToClasses,
            save: async (form) => { "use server"; return saveActivityGrid({}, form); },
          }}
          activities={activities}
          view="combined-ym-yw"
          showGroupColumn={false}
          showPlanningGroupColumn
          showOverwriteColumn={canManage}
          editable={canManage}
          storageKey="activities-combined-ym-yw"
          userId={user?.id ?? null}
        />
      </div>
    </main>
  );
}
