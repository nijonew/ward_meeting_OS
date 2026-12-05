import { redirect } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { AppHeader } from "@/components/AppHeader";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import { getYouthActivityRotations, type YouthActivityRotation } from "@/lib/data/youth-activity-schedule";
import { resolveByMonth } from "@/lib/data/month-rotation";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { classesForCombinedGroup } from "@/lib/data/class-activities-shared";
import { addRotationGroup, setRotationAnchorMonth } from "@/app/youth-activities/manage/rotations/actions";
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
 *
 * **Reworked to resolve by calendar month, not an advancing pointer,
 * 2026-12-06** (migration 118, the user's own request: "can we make
 * the rotations for combined activities a by-month type of thing? so
 * the drag order is good, but we should assign them by month") -- see
 * `resolveByMonth` (lib/data/month-rotation.ts) and
 * `generateCombinedYouthActivities`'s own updated doc comment for the
 * full reasoning. Each card now shows an editable Anchor Month (which
 * real month the first class, lowest Sort Order, is assigned to)
 * instead of a plain "Next up" line, since there's no single
 * advancing position left to point at.
 */
function RotationCard({ rotation, today }: { rotation: YouthActivityRotation; today: string }) {
  const availableClasses = classesForCombinedGroup(rotation.label)?.filter(
    (c) => !rotation.members.some((m) => m.group_name === c)
  ) ?? [];
  const groupNames = rotation.members.map((m) => m.group_name);
  const thisMonth = rotation.anchorMonth ? resolveByMonth(groupNames, rotation.anchorMonth, today, 0) : null;
  const nextMonth = rotation.anchorMonth ? resolveByMonth(groupNames, rotation.anchorMonth, today, 1) : null;

  const addGroup = async (formData: FormData) => {
    "use server";
    await addRotationGroup(rotation.id, (formData.get("group_name") as string) ?? "");
  };

  const setAnchor = async (formData: FormData) => {
    "use server";
    const month = formData.get("anchor_month") as string;
    await setRotationAnchorMonth(rotation.id, month ? `${month}-01` : "");
  };

  return (
    <div className="rounded border border-rule bg-surface p-6">
      <h2 className="font-display text-xl">{rotation.label}</h2>

      <form action={setAnchor} className="mt-3 flex flex-wrap items-center gap-2">
        <label className="text-xs text-ink-muted">
          Anchor month (first class is assigned to)
          <input
            type="month"
            name="anchor_month"
            defaultValue={rotation.anchorMonth?.slice(0, 7) ?? ""}
            required
            className="ml-2 rounded border border-rule bg-paper px-2 py-1 text-xs text-ink"
          />
        </label>
        <FormSubmitButton
          pendingLabel="Saving..."
          className="rounded border border-rule px-2 py-1 text-xs text-ink-muted hover:text-ink"
        >
          Save
        </FormSubmitButton>
      </form>

      {rotation.members.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">No classes in this rotation yet.</p>
      ) : (
        <>
          <p className="mt-4 text-xs text-ink-muted">
            This month: <span className="text-ink">{thisMonth ?? "—"}</span> &middot; Next month:{" "}
            <span className="text-ink">{nextMonth ?? "—"}</span>
          </p>
          <RotationGroupList rotationId={rotation.id} members={rotation.members} thisMonthGroup={thisMonth} />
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
  const today = getMountainTimeNow().dateIso;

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
          Drag to set each rotation&rsquo;s own order, or add/remove a class. Assignment is by
          calendar month -- set Anchor Month to whichever real month the first class (lowest in
          the list) is assigned to; every other month cycles through the list from there.
          Whichever upcoming Combined YM, Combined YM/YW, or Combined YW activity gets created
          next reads this to set its own Planning Group -- editing a specific activity&rsquo;s own
          Planning Group afterward (on its own Combined Activities page) always overrides this,
          and is never overwritten by it later.
        </p>
      </section>

      <div className="flex flex-col gap-4">
        {rotations.map((r) => (
          <RotationCard key={r.key} rotation={r} today={today} />
        ))}
      </div>
    </main>
  );
}
