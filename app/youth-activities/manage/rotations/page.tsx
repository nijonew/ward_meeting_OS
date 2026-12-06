import { saveRotationMonths, saveWeeklyActivityTypes } from "./actions";
import { redirect } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import { getYouthActivityRotations, getWeeklyActivityTypes, type YouthActivityRotation } from "@/lib/data/youth-activity-schedule";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { classesForCombinedGroup } from "@/lib/data/class-activities-shared";
import { RotationMonthsForm } from "@/components/youth-activities/RotationMonthsForm";
import { WeeklyActivityTypesForm } from "@/components/youth-activities/WeeklyActivityTypesForm";

/**
 * Combined-week rotation planning, editable at last -- the user's
 * own request, 2026-12-05: "please create rotation tables for the
 * three youth combined activity types. these can live in youth
 * activity planning. they will inform the planning group for youth
 * activities going forward."
 *
 * Closes a gap this file has flagged since the rotation engine itself
 * was first built (migration 032, 2026-09-05): "No dedicated UI to
 * reorder/edit the three rotations' membership lists... correcting
 * the base cycle means updating `youth_activity_rotation_members`
 * directly in Supabase." `autoGenerateCombinedYouthActivities`
 * (lib/data/youth-activity-schedule.ts) has generated these three
 * activity types on a rolling ~8-week horizon since 2026-10-16; it
 * just reads whatever this page saves, so correcting a month here is
 * what actually changes who gets assigned to plan it.
 *
 * **Rebuilt as a literal 12-month table, 2026-12-06** (migration 118,
 * the user's own clarification right after a first, same-week attempt
 * built a cyclic ordered-list-plus-anchor design instead: "I want to
 * plan rotations month by month for a full year and then have it
 * continue each year on that rotation unless changed."). Each
 * rotation is now exactly 12 independently-set rows (January through
 * December), with no drag-reorder and no advancing pointer at all --
 * keyed purely by month-of-year, so the same plan automatically
 * repeats every year with nothing to re-copy forward each January.
 * "Unless changed" is just editing a month's own dropdown and saving
 * again; a specific activity's own Planning Group (set on its
 * Combined-group page, ActivitiesTable's editable column) still
 * always overrides whatever this plan would have assigned, unchanged
 * from before this rework.
 *
 * **Gained a Weekly Activity Type table underneath, 2026-12-06**
 * (migration 121, the user's own request: "listing weeks 1-5 for ym
 * and for yw... used to determine which weeks of the month are which
 * type of activity"). This is the piece that actually decides WHICH
 * week-of-month produces a Combined YM / Combined YW / Combined
 * YM/YW activity at all (or none) -- the three rotation cards above
 * only ever decide WHO plans whichever activity that week turns out
 * to need. Confirmed via `AskUserQuestion` that editing it should
 * drive `generateCombinedYouthActivities` directly, not just sit as a
 * reference.
 */
function RotationCard({ rotation, currentMonth }: { rotation: YouthActivityRotation; currentMonth: number }) {
  const eligibleClasses = classesForCombinedGroup(rotation.label) ?? [];

  return (
    <div className="rounded border border-rule bg-surface p-6">
      <h2 className="font-display text-xl">{rotation.label}</h2>
      <RotationMonthsForm
        rotationId={rotation.id}
        months={rotation.months}
        eligibleClasses={eligibleClasses}
        currentMonth={currentMonth}
        save={async (form) => { "use server"; return saveRotationMonths(null, form); }}
      />
    </div>
  );
}

export default async function YouthActivityRotationsPage() {
  const { user, profile } = await getSessionUser();
  if (!user) redirect("/login");

  if (!hasFeature(profile, "youth_activity_planning")) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl flex-col px-6 py-12 sm:px-8">
        <AppHeader tag="Combined Activity Rotations" />
        <p className="mt-10 text-ink-muted">Your account doesn&rsquo;t have access to manage youth activities.</p>
      </main>
    );
  }

  const rotations = await getYouthActivityRotations();
  const weeklyTypes = await getWeeklyActivityTypes();
  const currentMonth = Number(getMountainTimeNow().dateIso.slice(5, 7));

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-6 py-12 sm:px-8">
      <AppHeader tag="Combined Activity Rotations" />

      <div>
        <Link href="/youth-activities/manage" className="text-xs text-ink-muted hover:text-ink">
          &larr; Manage Youth Activities
        </Link>
      </div>

      <section className="mt-4">
        <h1 className="rise-in font-display text-3xl leading-tight sm:text-4xl">Combined Activity Rotations</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Plan each rotation month by month -- the same 12-month plan repeats automatically every
          year until you change it here. Whichever upcoming Combined YM, Combined YM/YW, or
          Combined YW activity gets created next reads this to set its own Planning Group; editing
          a specific activity&rsquo;s own Planning Group afterward (on its own Combined Activities
          page) always overrides this, and is never overwritten by it later.
        </p>
      </section>

      <WeeklyActivityTypesForm ym={weeklyTypes.ym} yw={weeklyTypes.yw} save={async (form) => { "use server"; return saveWeeklyActivityTypes(null, form); }} />

      <div className="flex flex-col gap-4">
        {rotations.map((r) => (
          <RotationCard key={r.key} rotation={r} currentMonth={currentMonth} />
        ))}
      </div>
    </main>
  );
}
