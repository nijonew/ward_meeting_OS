import { useActionState } from "react";
import { YM_WEEKLY_TYPES, YW_WEEKLY_TYPES, WEEKLY_ACTIVITY_WEEK_NUMBERS } from "@/lib/data/youth-weekly-activity-constants";
import type { WeeklyActivityTypeRow } from "@/lib/data/youth-activity-schedule-service";

const initialState: { error?: string; success?: boolean } = {};

/**
 * YM and YW's own weekly activity type, side by side -- the user's
 * own request, 2026-12-06: "listing weeks 1-5 for ym and for yw...
 * used to determine which weeks of the month are which type of
 * activity." Drives `generateCombinedYouthActivities` directly, per
 * the user's own confirmed choice -- changing a week's type here
 * changes what actually gets generated for that week going forward.
 */
export function WeeklyActivityTypesForm({ ym, yw, save }: { ym: WeeklyActivityTypeRow[]; yw: WeeklyActivityTypeRow[]; save: (form: FormData) => Promise<{ error?: string; success?: boolean }> }) {
  const [state, formAction, pending] = useActionState((_previous: typeof initialState, form: FormData) => save(form), initialState);
  const ymByWeek = new Map(ym.map((r) => [r.week_number, r.activity_type]));
  const ywByWeek = new Map(yw.map((r) => [r.week_number, r.activity_type]));

  return (
    <form action={formAction} className="rounded border border-rule bg-surface p-6">
      <h2 className="font-display text-display-m">Weekly Activity Type</h2>
      <p className="mt-1 text-body text-ink-muted">
        Which kind of activity each week of the month is, for Young Men and Young Women
        independently -- this is what decides which Combined activity (if any) gets generated
        each week.
      </p>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-body">
          <thead>
            <tr className="border-b border-rule text-left font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              <th className="py-2 pr-3">Week</th>
              <th className="py-2 pr-3">Young Men</th>
              <th className="py-2">Young Women</th>
            </tr>
          </thead>
          <tbody>
            {WEEKLY_ACTIVITY_WEEK_NUMBERS.map((week) => (
              <tr key={week} className="border-b border-rule/60">
                <td className="py-2 pr-3 text-ink-muted">Week {week}</td>
                <td className="py-2 pr-3">
                  <select
                    name={`ym_week_${week}`}
                    defaultValue={ymByWeek.get(week) ?? ""}
                    className="w-full rounded border border-rule bg-paper px-2 py-1.5 text-caption text-ink"
                  >
                    {YM_WEEKLY_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="py-2">
                  <select
                    name={`yw_week_${week}`}
                    defaultValue={ywByWeek.get(week) ?? ""}
                    className="w-full rounded border border-rule bg-paper px-2 py-1.5 text-caption text-ink"
                  >
                    {YW_WEEKLY_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex items-center gap-3">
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
