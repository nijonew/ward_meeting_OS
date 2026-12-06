"use client";

import { useState } from "react";
import { RecurrenceToggle } from "@/components/reminders/RecurrenceFields";
import { LEAD_TIME_UNITS } from "@/lib/data/reminder-constants";
import { SubmitButton } from "@/components/submit/SubmitButton";

// text-base, not text-sm -- same mobile-friendliness reasoning as
// AnnouncementForm.tsx's own INPUT_CLASS (iOS Safari auto-zooms the
// whole page on focus for any control under 16px).
const INPUT_CLASS = "rounded border border-rule bg-paper px-3 py-2 text-base text-ink";
const LABEL_CLASS = "text-xs text-ink-muted";

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
];

export interface ReminderFormInitial {
  title: string;
  body: string | null;
  scope: "personal" | "calling";
  calling_id: string | null;
  is_recurring: boolean;
  due_date: string | null;
  start_date: string;
  expiration_date: string | null;
  recurrence_type: string | null;
  recurrence_interval_weeks: number | null;
  recurrence_days_of_week: string | null;
  recurrence_nth_occurrence: number | null;
  recurrence_day_of_week: number | null;
  recurrence_day_of_month: number | null;
  recurrence_month: number | null;
  lead_time_value: number | null;
  lead_time_unit: string | null;
  status: string;
}

export interface ReminderCallingOption {
  id: string;
  name: string;
}

/**
 * Reminder submission -- mirrors `AnnouncementForm.tsx`'s own
 * structure (the user's own request, 2026-12-06: "a form similar to
 * the announcement form and the user can say if it is personal or a
 * calling reminder"): same `onSubmit`/`initial`/`mode` shape so
 * `/submit/reminder` (create) and `/reminders/[id]/edit` (edit) can
 * share one component, same as Announcements' own create/edit split.
 * `mode="edit"` additionally shows a Status select the create form has
 * no equivalent of -- a brand-new reminder always starts Active.
 */
export function ReminderForm({
  onSubmit,
  callings,
  pending,
  initial,
  mode = "create",
}: {
  onSubmit: (formData: FormData) => Promise<void>;
  callings: ReminderCallingOption[];
  pending?: boolean;
  initial?: ReminderFormInitial;
  mode?: "create" | "edit";
}) {
  const [scope, setScope] = useState<"personal" | "calling">(initial?.scope ?? "personal");

  return (
    <form action={pending === undefined ? onSubmit : undefined} onSubmit={pending === undefined ? undefined : (event) => {
      event.preventDefault();
      if (!pending) void onSubmit(new FormData(event.currentTarget));
    }} className="mt-6">
      <fieldset className="flex flex-col gap-3" disabled={pending}>
        {mode === "edit" && (
          <label className={LABEL_CLASS}>
            Status
            <select name="status" defaultValue={initial?.status ?? "active"} className={`mt-1 block w-full ${INPUT_CLASS}`}>
              {STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        )}

        <fieldset className="flex gap-4 text-sm text-ink">
          <label className="flex items-center gap-2">
            <input type="radio" name="scope" value="personal" checked={scope === "personal"} onChange={() => setScope("personal")} />
            Personal
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="scope" value="calling" checked={scope === "calling"} onChange={() => setScope("calling")} />
            Calling
          </label>
        </fieldset>

        {scope === "calling" && (
          <label className={LABEL_CLASS}>
            Which calling is this reminder for?
            <select name="calling_id" required defaultValue={initial?.calling_id ?? ""} className={`mt-1 block w-full ${INPUT_CLASS}`}>
              <option value="" disabled>
                Choose a calling
              </option>
              {callings.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <input type="text" name="title" required defaultValue={initial?.title} placeholder="Reminder Title" className={INPUT_CLASS} />
        <textarea name="body" rows={3} defaultValue={initial?.body ?? ""} placeholder="Details (optional)" className={INPUT_CLASS} />

        <RecurrenceToggle
          initial={
            initial
              ? {
                  recurring: initial.is_recurring,
                  recurrenceType: initial.recurrence_type,
                  intervalWeeks: initial.recurrence_interval_weeks,
                  daysOfWeek: (initial.recurrence_days_of_week ?? "").split(",").filter(Boolean).map(Number),
                  nthOccurrence: initial.recurrence_nth_occurrence,
                  dayOfWeek: initial.recurrence_day_of_week,
                  dayOfMonth: initial.recurrence_day_of_month,
                  month: initial.recurrence_month,
                }
              : undefined
          }
        >
          {(recurring) => (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {!recurring && (
                <label className={LABEL_CLASS}>
                  Due Date
                  <input
                    type="date"
                    name="due_date"
                    defaultValue={initial?.due_date ?? ""}
                    className={`mt-1 block w-full ${INPUT_CLASS}`}
                  />
                </label>
              )}
              <label className={LABEL_CLASS}>
                {recurring ? "Starts" : "Start Date"}
                <input
                  type="date"
                  name="start_date"
                  defaultValue={initial?.start_date ?? ""}
                  className={`mt-1 block w-full ${INPUT_CLASS}`}
                />
              </label>
              <label className={LABEL_CLASS}>
                Expires (leave blank if never)
                <input
                  type="date"
                  name="expiration_date"
                  defaultValue={initial?.expiration_date ?? ""}
                  className={`mt-1 block w-full ${INPUT_CLASS}`}
                />
              </label>
            </div>
          )}
        </RecurrenceToggle>

        <div className="rounded border border-rule px-3 py-2">
          <p className={LABEL_CLASS}>Remind ahead of the due date? (optional)</p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <input
              type="number"
              name="lead_time_value"
              min={1}
              defaultValue={initial?.lead_time_value ?? ""}
              placeholder="e.g. 2"
              className={`${INPUT_CLASS} w-20`}
            />
            <select name="lead_time_unit" defaultValue={initial?.lead_time_unit ?? ""} className={INPUT_CLASS}>
              <option value="">(no lead time -- due date only)</option>
              {LEAD_TIME_UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
            before due
          </div>
        </div>

        {pending === undefined ? <SubmitButton /> : (
          <button className="w-fit rounded bg-accent px-4 py-2 text-paper">
            {pending ? "Saving…" : mode === "edit" ? "Save reminder" : "Add reminder"}
          </button>
        )}
      </fieldset>
    </form>
  );
}
