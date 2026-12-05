"use client";

import { useActionState } from "react";
import Link from "next/link";
import { generateYouthActivities } from "@/app/youth-activities/actions";

const initialState: { error?: string; created?: number; skippedExisting?: number } = {};

export function GenerateYouthActivitiesForm() {
  const [state, formAction, pending] = useActionState(generateYouthActivities, initialState);

  return (
    <div className="rounded border border-rule bg-surface p-6">
      <h2 className="font-display text-xl">Generate Combined Activities</h2>
      <p className="mt-1 text-sm text-ink-muted">
        Creates placeholder Combined YM (1st Wednesday), Combined YW (2nd &amp; 4th), and Combined
        YM/YW (3rd) activities through the chosen date, rotating the planning group automatically.
        Each is created tentative (unconfirmed, draft) with a &ldquo;(TBD)&rdquo; title. Edit
        the real activity in below once it&rsquo;s decided. Safe to run again later; existing dates
        are never duplicated.
      </p>
      <p className="mt-2 text-xs text-ink-muted">
        This already happens on its own, about 8 weeks out, every time anyone views an activities
        page &mdash; use this only to generate further ahead than that, or right after{" "}
        <Link href="/youth-activities/manage/rotations" className="underline hover:text-ink">
          changing a rotation&rsquo;s membership
        </Link>
        .
      </p>

      <form action={formAction} className="mt-4 flex flex-wrap items-center gap-3">
        <label className="text-xs text-ink-muted">
          Through
          <input
            type="date"
            name="through_date"
            required
            className="ml-2 rounded border border-rule bg-paper px-2 py-1.5 text-xs text-ink"
          />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-accent px-4 py-2 text-xs font-medium text-paper transition-colors hover:bg-accent-deep disabled:opacity-50"
        >
          {pending ? "Generating..." : "Generate"}
        </button>
      </form>

      {state.error && <p className="mt-3 text-sm text-danger">{state.error}</p>}
      {state.created !== undefined && (
        <p className="mt-3 text-sm text-ink">
          Created {state.created} activit{state.created === 1 ? "y" : "ies"}
          {state.skippedExisting ? ` (${state.skippedExisting} already had a scheduled activity and were skipped)` : ""}.
        </p>
      )}
    </div>
  );
}
