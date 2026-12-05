import { redirect } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { AppHeader } from "@/components/AppHeader";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import { getYouthActivityRotations, type YouthActivityRotation } from "@/lib/data/youth-activity-schedule";
import { classesForCombinedGroup } from "@/lib/data/class-activities-shared";
import { addRotationGroup } from "@/app/youth-activities/manage/rotations/actions";
import { FormSubmitButton } from "@/components/FormSubmitButton";

// Dynamically imported, not a static import (matching /rotations' own
// RotationMemberList, 2026-11-14 pre-launch performance pass) -- pulls
// in @dnd-kit/core/sortable/utilities for its own drag handle, which
// would otherwise get hoisted into the JS chunk every page shares.
const RotationGroupList = dynamic(() =>
  import("@/components/youth-activities/RotationGroupList").then((mod) => mod.RotationGroupList),
);

/**
 * Combined-week rotation membership, editable at last -- the user's
 * own request, 2026-12-05: "please create rotation tables for the
 * three youth combined activity types. these can live in youth
 * activity planning. they will inform the planning group for youth
 * activities going forward. I will fill them in once created. then
 * youth combined activities can be treated like the other events that
 * are created on a rolling basis."
 *
 * Closes a gap this file has flagged since the rotation engine itself
 * was first built (migration 032, 2026-09-05): "No dedicated UI to
 * reorder/edit the three rotations' membership lists... correcting
 * the base cycle means updating `youth_activity_rotation_members`
 * directly in Supabase." The rolling-basis half of this request is
 * already live and needs nothing further -- `autoGenerateCombinedYouthActivities`
 * (lib/data/youth-activity-schedule.ts) has generated these three
 * activity types on the same ~8-week rolling horizon as meetings since
 * 2026-10-16; it just reads whatever these three lists say, so
 * correcting them here is what actually changes who gets assigned to
 * plan a future week.
 */
function RotationCard({ rotation }: { rotation: YouthActivityRotation }) {
  const availableClasses = classesForCombinedGroup(rotation.label)?.filter(
    (c) => !rotation.members.some((m) => m.group_name === c)
  ) ?? [];

  const addGroup = async (formData: FormData) => {
    "use server";
    await addRotationGroup(rotation.id, (formData.get("group_name") as string) ?? "");
  };

  const nextUpLabel = rotation.members[rotation.next_index % Math.max(rotation.members.length, 1)]?.group_name;

  return (
    <div className="rounded border border-rule bg-surface p-6">
      <h2 className="font-display text-xl">{rotation.label}</h2>

      {rotation.members.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">No classes in this rotation yet.</p>
      ) : (
        <>
          <p className="mt-4 text-xs text-ink-muted">
            Next up: <span className="text-ink">{nextUpLabel}</span>
          </p>
          <RotationGroupList rotationId={rotation.id} members={rotation.members} nextIndex={rotation.next_index} />
        </>
      )}

      {availableClasses.length > 0 && (
        <form action={addGroup} className="mt-4 flex items-center gap-2">
          <select
            name="group_name"
            defaultValue=""
            className="flex-1 rounded border border-rule bg-paper px-2 py-1.5 text-xs text-ink"
          >
            <option value="" disabled>
              Add a class&hellip;
            </option>
            {availableClasses.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <FormSubmitButton
            pendingLabel="Adding..."
            className="rounded border border-accent px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/10"
          >
            Add
          </FormSubmitButton>
        </form>
      )}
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
          Drag to set each rotation&rsquo;s own order, or add/remove a class. This is what
          decides which class is on the hook to plan each upcoming Combined YM, Combined
          YM/YW, and Combined YW activity -- those keep generating automatically about 8
          weeks out, the same as every other upcoming activity, reading whatever order is
          saved here.
        </p>
      </section>

      <div className="flex flex-col gap-4">
        {rotations.map((r) => (
          <RotationCard key={r.key} rotation={r} />
        ))}
      </div>
    </main>
  );
}
