import { useActionState } from "react";
import type { YouthActivityRotationMonth } from "@/lib/data/youth-activity-schedule-service";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const initialState: { error?: string; success?: boolean } = {};

/**
 * One rotation's own 12-month plan, all saved at once -- the user's
 * own request, 2026-12-06: "I want to plan rotations month by month
 * for a full year and then have it continue each year on that
 * rotation unless changed." Each month is independently set from a
 * dropdown (no drag-reorder, no cyclic math -- see
 * youth-activity-schedule.ts's own top comment for the earlier design
 * this replaced); the whole thing is keyed by month-of-year alone, so
 * saving it here is also what every future January/February/etc.
 * reads from, forever, until this is edited again.
 */
export function RotationMonthsForm({
  rotationId,
  months,
  eligibleClasses,
  currentMonth,
  save,
}: {
  rotationId: string;
  months: YouthActivityRotationMonth[];
  eligibleClasses: string[];
  currentMonth: number;
  save: (form: FormData) => Promise<{ error?: string; success?: boolean }>;
}) {
  const [state, formAction, pending] = useActionState((_previous: typeof initialState, form: FormData) => save(form), initialState);
  const byMonth = new Map(months.map((m) => [m.month_of_year, m.group_name]));

  return (
    <form action={formAction} className="mt-4">
      <input type="hidden" name="rotation_id" value={rotationId} />
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {MONTH_NAMES.map((name, i) => {
          const monthOfYear = i + 1;
          const isCurrent = monthOfYear === currentMonth;
          return (
            <label
              key={monthOfYear}
              className={`flex items-center justify-between gap-2 rounded px-2 py-1 text-body ${isCurrent ? "bg-accent-soft" : ""}`}
            >
              <span className={isCurrent ? "text-ink" : "text-ink-muted"}>{name}</span>
              <select
                name={`month_${monthOfYear}`}
                defaultValue={byMonth.get(monthOfYear) ?? ""}
                className="rounded border border-rule bg-paper px-2 py-1 text-caption text-ink"
              >
                <option value="">Not yet decided</option>
                {eligibleClasses.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </div>

      <div className="mt-3 flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-accent px-4 py-2 text-caption font-medium text-paper transition-colors hover:bg-accent-deep disabled:opacity-50"
        >
          {pending ? "Saving..." : "Save"}
        </button>
        {state.error && <p className="text-caption text-danger">{state.error}</p>}
        {state.success && <p className="text-caption text-ink-muted">Saved.</p>}
      </div>
    </form>
  );
}
