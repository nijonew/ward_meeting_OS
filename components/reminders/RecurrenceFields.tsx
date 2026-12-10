import { useState } from "react";
import { WEEKDAY_NAMES, NTH_OCCURRENCE_NAMES } from "@/lib/data/announcement-constants";
import { REMINDER_RECURRENCE_TYPES, MONTH_NAMES } from "@/lib/data/reminder-constants";

const SELECT_CLASS = "rounded border border-rule bg-paper px-2 py-2 text-caption text-ink";

export interface ReminderRecurrenceInitial {
  recurring: boolean;
  recurrenceType: string | null;
  intervalWeeks: number | null;
  daysOfWeek: number[];
  nthOccurrence: number | null;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  month: number | null;
}

/**
 * "Is this recurring?" toggle + cadence picker for the Reminder submit
 * form -- a genuinely new, richer component rather than an extension
 * of Announcements' own `RecurrenceToggle` (components/submit/
 * RecurrenceFields.tsx), matching this app's own precedent of
 * Announcements deliberately NOT reusing Meeting Schedule's bigger
 * cadence engine either: each feature gets its own picker sized to its
 * own real need, not one overloaded component. Reminders needs
 * strictly more than Announcements ever did -- several weekdays at
 * once, an every-Nth-week interval, and a new "Annually" shape -- the
 * user's own request, 2026-12-06: "certain days of the week... every
 * xth week... nth month of the year."
 */
export function RecurrenceToggle({
  children,
  initial,
}: {
  children: (recurring: boolean) => React.ReactNode;
  initial?: ReminderRecurrenceInitial;
}) {
  const [recurring, setRecurring] = useState(initial?.recurring ?? false);
  return (
    <div className="flex flex-col gap-3">
      <label className="flex items-center gap-2 text-body text-ink">
        <input type="hidden" name="is_recurring" value="" />
        <input type="checkbox" name="is_recurring" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} />
        This repeats, rather than having one single due date
      </label>
      {recurring && (
        <RecurrenceFields
          initialRecurrenceType={initial?.recurrenceType ?? "weekly"}
          initialIntervalWeeks={initial?.intervalWeeks ?? 1}
          initialDaysOfWeek={initial?.daysOfWeek ?? []}
          initialNthOccurrence={initial?.nthOccurrence ?? 1}
          initialDayOfWeek={initial?.dayOfWeek ?? 0}
          initialDayOfMonth={initial?.dayOfMonth ?? 1}
          initialMonth={initial?.month ?? 1}
        />
      )}
      {children(recurring)}
    </div>
  );
}

function RecurrenceFields({
  initialRecurrenceType,
  initialIntervalWeeks,
  initialDaysOfWeek,
  initialNthOccurrence,
  initialDayOfWeek,
  initialDayOfMonth,
  initialMonth,
}: {
  initialRecurrenceType: string;
  initialIntervalWeeks: number;
  initialDaysOfWeek: number[];
  initialNthOccurrence: number;
  initialDayOfWeek: number;
  initialDayOfMonth: number;
  initialMonth: number;
}) {
  const [recurrenceType, setRecurrenceType] = useState(initialRecurrenceType);
  const [daysChecked, setDaysChecked] = useState<Set<number>>(new Set(initialDaysOfWeek));

  const toggleDay = (day: number) => {
    setDaysChecked((prev) => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  };

  return (
    <div className="rounded border border-rule px-3 py-2">
      <label className="text-caption text-ink-muted">
        How often?
        <select
          name="recurrence_type"
          value={recurrenceType}
          onChange={(e) => setRecurrenceType(e.target.value)}
          className={`mt-1 block w-full ${SELECT_CLASS}`}
        >
          {REMINDER_RECURRENCE_TYPES.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </label>

      {recurrenceType === "weekly" && (
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-caption text-ink-muted">
            Every
            <input
              type="number"
              name="recurrence_interval_weeks"
              min={1}
              defaultValue={initialIntervalWeeks}
              className={`${SELECT_CLASS} w-16`}
            />
            week(s), on:
          </div>
          <div className="flex flex-wrap gap-2">
            {WEEKDAY_NAMES.map((d, i) => (
              <label key={d} className="flex items-center gap-1 text-caption text-ink">
                <input
                  type="checkbox"
                  name="recurrence_days_of_week"
                  value={i}
                  checked={daysChecked.has(i)}
                  onChange={() => toggleDay(i)}
                />
                {d}
              </label>
            ))}
          </div>
        </div>
      )}

      {recurrenceType === "monthly_nth_weekday" && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-caption text-ink-muted">
          The
          <select name="recurrence_nth_occurrence" required defaultValue={initialNthOccurrence} className={SELECT_CLASS}>
            {NTH_OCCURRENCE_NAMES.map((n, i) => (
              <option key={n} value={i + 1}>
                {n}
              </option>
            ))}
          </select>
          <select name="recurrence_day_of_week" required defaultValue={initialDayOfWeek} className={SELECT_CLASS}>
            {WEEKDAY_NAMES.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
          of the month
        </div>
      )}

      {recurrenceType === "monthly_day_of_month" && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-caption text-ink-muted">
          The
          <input
            type="number"
            name="recurrence_day_of_month"
            required
            min={1}
            max={31}
            defaultValue={initialDayOfMonth}
            placeholder="Day"
            className={`${SELECT_CLASS} w-16`}
          />
          of the month
        </div>
      )}

      {recurrenceType === "annual" && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-caption text-ink-muted">
          Every
          <select name="recurrence_month" required defaultValue={initialMonth} className={SELECT_CLASS}>
            {MONTH_NAMES.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
          <input
            type="number"
            name="recurrence_day_of_month"
            required
            min={1}
            max={31}
            defaultValue={initialDayOfMonth}
            placeholder="Day"
            className={`${SELECT_CLASS} w-16`}
          />
        </div>
      )}
    </div>
  );
}
