"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ColumnResizeHandle } from "@/components/ColumnResizeHandle";
import { DualScrollbar } from "@/components/DualScrollbar";
import { useResizableColumns } from "@/lib/hooks/use-resizable-columns";
import type { TeachingGridRow } from "@/lib/data/teaching-assignments";

const initialState: { error?: string; success?: boolean } = {};

const COLUMNS = [
  { key: "sunday", label: "Sunday" },
  { key: "teacher", label: "Teacher" },
  { key: "topic", label: "Topic" },
  { key: "notes", label: "Notes" },
  { key: "cancelled", label: "Cancelled" },
] as const;
type ColumnKey = (typeof COLUMNS)[number]["key"];

/** First-visit-only starting widths (px) -- see
 *  CallingPlanningGridForm's own 2026-11-28 comment for the full
 *  reasoning behind this feature. Teacher/Topic/Notes are all free
 *  text (Teacher especially, since it can hold several comma-separated
 *  names) and start wider than the fixed-shape Sunday/Cancelled
 *  columns. */
const DEFAULT_COLUMN_WIDTHS: Record<ColumnKey, number> = {
  sunday: 130,
  teacher: 220,
  topic: 220,
  notes: 220,
  cancelled: 100,
};
const MIN_COLUMN_WIDTH = 72;

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/**
 * The grid itself, as its own client component -- same reasoning as
 * AssignmentGridForm (components/rotations/AssignmentGridForm.tsx):
 * dirty-tracking and a pending/success indicator both need client
 * state, which a plain server-action <form> can't give on its own.
 *
 * formatDate is defined locally rather than passed in as a prop --
 * Next.js's Server Components model only allows a Server Action to
 * cross the server/client boundary as a function; a plain function prop
 * (this page's own server component used to pass one in) throws at
 * render time. Root-caused 2026-09-08 against a "page couldn't load"
 * report -- see the identical fix in AssignmentGridForm.tsx.
 *
 * **Reworked 2026-11-05**: one class per instance, with real Teacher
 * and Topic columns (previously a single, class-named column holding
 * one combined free-text field) -- the user's own request. `teachingClass`
 * is carried as a hidden field so saveTeachingGrid knows which
 * class_name every row in this one submit belongs to; every other field
 * name is just "<date>::teacher"/"<date>::topic". Reused as-is by both
 * Youth Teaching Planning's per-class page and the new
 * /adult-teaching-planning page (Elders Quorum and Relief Society,
 * rendered as two separate instances of this same component side by
 * side) -- the mechanism is identical, only the class differs.
 *
 * Row contrast (2026-10-10, `even:bg-accent-soft`/`hover:bg-accent/15`)
 * is unchanged -- see CallingPlanningGridForm's own comment for the
 * full reasoning.
 *
 * **Gained a Cancelled column, 2026-11-14** -- second-hour class
 * cancellations (see Meeting Cancellations' own new checkbox,
 * lib/data/meeting-cancellations.ts). Same hidden-"false"-before-the-
 * real-checkbox convention as every other boolean toggle in this app's
 * grids (e.g. ActivitiesTable's own Confirmed column) -- an unchecked
 * box submits nothing on its own, so without the fallback, unchecking
 * it would never actually save `false`. A row's own `cancellationNote`
 * (set by the cancellation sweep, not editable here) rides along as a
 * hidden field purely so an ordinary Teacher/Topic edit elsewhere on
 * the same grid can't accidentally clear it on save -- saveTeachingGrid
 * deletes and reinserts every submitted row regardless of which fields
 * actually changed.
 *
 * **Teacher field gained searchable, substring-matched suggestions on
 * 2026-11-14, then reverted back to a plain text field on 2026-11-17**
 * (the user's own request: "I want to be able to add more than one
 * teacher in the teacher planning. I think the way to do that is to
 * not have a selectable name, but only a short entry field"). The
 * suggestion dropdown's own "pick a name" action replaced the field's
 * entire value outright (`SuggestedTextField.tsx`'s `pick()`) -- fine
 * for choosing exactly one teacher, but it meant clicking a suggestion
 * after typing a first name's own text (e.g. "Jane Doe, ") wiped that
 * typing out, making it look impossible to list more than one teacher
 * in the same cell. `teacher_name` has always been plain free text
 * (migration 042's own design, a name/topic/both, never a person FK),
 * so nothing about the data model needed to change -- a plain
 * `<input>`, same as Topic right next to it, already lets an admin
 * type "Jane Doe, John Smith" and have it save exactly as typed.
 * `SuggestedTextField.tsx` itself is deleted outright along with this
 * -- it had no other caller.
 *
 * **Gained a Notes column, 2026-11-28** -- the user's own request: "a
 * populatable note field to each entry... visible from the public
 * view." Plain free text, same shape as Teacher/Topic, shared by both
 * Teaching Planning pages with no per-domain toggle -- unlike the
 * read-only `TeachingGridReadOnly`, this editable form has never had a
 * column-level opt-out for one domain vs. the other.
 *
 * **Columns gained real, drag-to-resize widths, 2026-12-02** (the
 * user's own request, applying the mechanism first built for Calling
 * Planning to every other "favorite grid format" page: "Lets do 1-4").
 * Same `table-layout: fixed` + `<colgroup>` + `useResizableColumns`/
 * `ColumnResizeHandle` wiring as that grid -- see its own 2026-11-28
 * comment for the full reasoning. Widths are stored per `teachingClass`
 * (`/adult-teaching-planning` renders two independent instances of this
 * component side by side, Elders Quorum and Relief Society, which need
 * their own remembered widths rather than clobbering each other's).
 */
/**
 * Reads go through a TanStack Query cache (2026-12-02). Deliberately
 * Query only -- no TanStack Table, no virtualization. This grid has no
 * sorting and no filtering to hand to a row model, and renders a few
 * dozen rows, so both would be pure overhead (Table also opts the
 * component out of React Compiler memoization). What was actually
 * costly here was the save: it revalidated this very page, forcing a
 * full server re-render of what you were already looking at. The grid
 * now refetches just its own rows instead.
 */
export function TeachingGridForm({
  teachingClass,
  rows: initialRows,
  throughDate,
  userId,
  fetchRows,
  saveRows,
  preloaded = false,
}: {
  teachingClass: string;
  rows: TeachingGridRow[];
  /** The page's own "through" date -- part of the cache key, and what
   *  the refetch action resolves rows for. */
  throughDate: string;
  /** The signed-in account's own id, so this grid's remembered column
   *  widths are scoped per person rather than shared by whoever last
   *  touched it on the same browser -- see useResizableColumns. */
  userId?: string | null;
  fetchRows: (teachingClass: string, through: string) => Promise<TeachingGridRow[]>;
  saveRows: (form: FormData, baseline: TeachingGridRow[]) => Promise<{ error?: string; success?: boolean }>;
  preloaded?: boolean;
}) {
  const queryClient = useQueryClient();
  const queryKey = useMemo(
    () => ["teaching-grid", teachingClass, throughDate] as const,
    [teachingClass, throughDate]
  );
  const { data: serverRows = [], isFetching } = useQuery({
    queryKey,
    queryFn: () => fetchRows(teachingClass, throughDate),
    initialData: initialRows,
    refetchOnMount: !preloaded,
  });

  const [draftBase, setDraftBase] = useState<TeachingGridRow[] | null>(null);
  const dirty = draftBase !== null;
  const rows = draftBase ?? serverRows;
  // Fields stay uncontrolled -- see this component's own note above on
  // why Query alone was the right scope here.
  const save = useMutation({
    mutationFn: (formData: FormData) => saveRows(formData, rows),
    onSuccess: async (result) => {
      if (!result?.success) return;
      await queryClient.invalidateQueries({ queryKey });
      setDraftBase(null);
    },
  });
  const state = save.data ?? initialState;
  const pending = save.isPending;
  const { widths, resizeColumn, resetColumn } = useResizableColumns<ColumnKey>(
    `teaching-grid-column-widths::${teachingClass}`,
    DEFAULT_COLUMN_WIDTHS,
    userId
  );

  // Reset "dirty" the moment a save completes -- adjusting state during
  // render rather than an effect, matching AssignmentGridForm.

  const totalTableWidth = COLUMNS.reduce((sum, c) => sum + widths[c.key], 0);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        // Fields here are uncontrolled, so the live <form> itself is the
        // source of truth -- read it at submit time and hand it to the
        // mutation, instead of letting Next run the action directly (which
        // would revalidate this whole page).
        if (dirty && !pending) save.mutate(new FormData(e.currentTarget));
      }}
      onChange={() => setDraftBase((current) => current ?? serverRows)}
    >
      <input type="hidden" name="class_name" value={teachingClass} />
      <fieldset disabled={pending}>
      <div className="mt-4">
        <DualScrollbar>
          <table className="border-collapse text-sm" style={{ tableLayout: "fixed", width: totalTableWidth }}>
            <colgroup>
              {COLUMNS.map((c) => (
                <col key={c.key} style={{ width: widths[c.key] }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {COLUMNS.map((c) => (
                  <th
                    key={c.key}
                    className={`relative py-2 pl-2 pr-4 font-mono text-[10px] uppercase tracking-wider text-ink-muted/70 ${
                      c.key === "cancelled" ? "text-center" : "text-left"
                    }`}
                  >
                    {c.label}
                    <ColumnResizeHandle
                      onResize={(deltaX) => resizeColumn(c.key, deltaX, MIN_COLUMN_WIDTH)}
                      onReset={() => resetColumn(c.key)}
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={JSON.stringify(row)} className="border-t border-rule-strong/40 even:bg-accent-soft hover:bg-accent/15">
                  <td className="px-2 py-2 align-top text-xs text-ink">
                    {formatDate(row.classDate)}
                    {row.cancelled && (
                      <div className="font-mono text-[10px] uppercase tracking-wider text-danger">Cancelled</div>
                    )}
                  </td>
                  <td className="px-2 py-1.5 align-top">
                    <input
                      type="text"
                      name={`${row.classDate}::teacher`}
                      defaultValue={row.teacher}
                      placeholder="One name, or several separated by commas"
                      className="w-full rounded border border-rule bg-paper px-2 py-1.5 text-xs text-ink"
                    />
                  </td>
                  <td className="px-2 py-1.5 align-top">
                    <input
                      type="text"
                      name={`${row.classDate}::topic`}
                      defaultValue={row.topic}
                      className="w-full rounded border border-rule bg-paper px-2 py-1.5 text-xs text-ink"
                    />
                    {row.cancelled && row.cancellationNote && (
                      <div className="mt-1 text-xs text-danger">Cancelled: {row.cancellationNote}</div>
                    )}
                  </td>
                  <td className="px-2 py-1.5 align-top">
                    <input
                      type="text"
                      name={`${row.classDate}::notes`}
                      defaultValue={row.notes ?? ""}
                      className="w-full rounded border border-rule bg-paper px-2 py-1.5 text-xs text-ink"
                    />
                  </td>
                  <td className="px-2 py-1.5 text-center align-top">
                    <input type="hidden" name={`${row.classDate}::cancelled`} value="false" />
                    <input
                      type="checkbox"
                      name={`${row.classDate}::cancelled`}
                      value="true"
                      defaultChecked={row.cancelled}
                    />
                    <input type="hidden" name={`${row.classDate}::cancellation_note`} value={row.cancellationNote ?? ""} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DualScrollbar>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button
          type="submit"
          disabled={!dirty || pending}
          className="rounded bg-accent px-4 py-2 text-sm font-medium text-paper transition-colors hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? "Saving..." : "Save All Changes"}
        </button>
        {(state.error || save.isError) && <p role="alert" className="text-sm text-danger">{state.error ?? "Could not save the teaching schedule."}</p>}
        {!pending && !dirty && state.success && !state.error && <p className="text-sm text-success">Saved.</p>}
        {isFetching && !pending && <p className="text-xs text-ink-muted">Refreshing&hellip;</p>}
      </div>
      </fieldset>
    </form>
  );
}
