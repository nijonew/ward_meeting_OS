"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAssignmentRows } from "@/app/rotations/query-actions";
import { saveAssignmentGrid } from "@/app/rotations/actions";
import { ColumnResizeHandle } from "@/components/ColumnResizeHandle";
import { DualScrollbar } from "@/components/DualScrollbar";
import { useResizableColumns } from "@/lib/hooks/use-resizable-columns";
import type { GridColumn, GridRow } from "@/lib/data/rotations";
// UNLISTED_CALLING_VALUE comes from the pure, server-free sibling file,
// not from "@/lib/data/rotations" directly -- that module imports
// next/headers via createClient, and a real (non-type) import of
// anything from it would pull that into this client component's own
// bundle. See rotations-shared.ts's own comment for the full reasoning
// -- found the hard way 2026-10-31 (a production build failure, not a
// type error) when this constant first needed importing as a value
// here, not just as a type.
import { UNLISTED_CALLING_VALUE } from "@/lib/data/rotations-shared";
import type { MeetingTypeSlug } from "@/lib/types";

const initialState: { error?: string; success?: boolean; clearedVacant?: number } = {};

/** First-visit-only starting widths (px) -- see
 *  CallingPlanningGridForm's own 2026-11-28 comment for the full
 *  reasoning. "meeting" (a short formatted date) stays narrow; every
 *  role column starts wider, since a calling name picked from its own
 *  dropdown can run long ("Stake High Councilor (Area)"). */
const MEETING_COLUMN_KEY = "meeting";
const MEETING_COLUMN_WIDTH = 140;
const ROLE_COLUMN_DEFAULT_WIDTH = 220;
const MIN_COLUMN_WIDTH = 90;

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/**
 * Picks a CALLING, never a person (2026-10-31, the user's own request:
 * "I don't want rotations to ever say anyone's name") -- saving resolves
 * the chosen calling to its current holder server-side (saveAssignmentGrid).
 * The UNLISTED_CALLING_VALUE option only appears when this specific
 * cell's own current value IS that sentinel -- it means a real
 * assignment already exists here that doesn't map to any calling this
 * column tracks, and leaving it selected keeps that assignment intact
 * on save rather than silently clearing it.
 *
 * **Bug found and fixed 2026-11-01** (the user's own report: "ensure
 * that the upper part of the rotations page updates upon pressing
 * push"). `revalidatePath("/rotations")` (pushRotation,
 * app/rotations/actions.ts) already delivers fresh `rows`/`columns`
 * props after a push completes -- the grid just never showed it,
 * since every `<select>` here is `defaultValue`-based (uncontrolled)
 * and its row/column keys (`row.meetingId`/`c.key`) never change, so
 * React keeps reusing the same mounted element and only ever applies
 * `defaultValue` once, at first mount. Same bug class already found
 * and fixed elsewhere in this app (SacramentProgramSection's `ItemRow`,
 * CallingPlanningGridForm) -- keying the element on its own current
 * value forces a clean remount with a fresh default exactly when that
 * value actually changes, never during an in-progress, unsaved edit
 * (since `value` only updates once new server data actually arrives).
 */
function CallingCell({ name, callings, value }: { name: string; callings: { id: string; name: string }[]; value: string }) {
  const options =
    value === UNLISTED_CALLING_VALUE
      ? [{ id: UNLISTED_CALLING_VALUE, name: "Currently assigned (not a tracked calling)" }, ...callings]
      : callings;
  return (
    <select
      key={value}
      name={name}
      defaultValue={value}
      className="w-full rounded border border-rule bg-paper px-2 py-1.5 text-xs text-ink"
    >
      <option value="">Unassigned</option>
      {options.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

/**
 * The grid itself, as its own client component -- needed for two things
 * a plain server-action <form> can't do (the user's own feedback,
 * 2026-09-06): show that a save actually happened ("there does not seem
 * to be any response and thus there is no confidence that anything
 * happened"), and disable Save until something's actually been changed.
 *
 * formatDate is defined locally rather than passed in as a prop --
 * root-caused 2026-09-08 against a "page couldn't load" report: this
 * page's server component used to pass a plain JS function in as a
 * prop, which Next.js's Server Components model doesn't allow crossing
 * the server/client boundary (only a Server Action can cross as a
 * function) -- it throws at render time. This is the most likely
 * explanation for this exact never-reproduced bug report from
 * 2026-09-06/08.
 *
 * **Picks a calling, never a person, 2026-10-31** (the user's own
 * request: "I don't want rotations to ever say anyone's name") -- see
 * CallingCell above and getAssignmentGrid/saveAssignmentGrid's own doc
 * comments for the full redesign.
 *
 * **Row contrast, 2026-10-10** (the user's own report: "rows blend
 * together quite a bit") -- `even:bg-accent-soft` zebra striping plus
 * `hover:bg-accent/15`, applied identically across every "favorite
 * grid format" page in this app (also CallingPlanningGridForm,
 * ActivitiesTable, TeachingGridForm, and the Dashboard meeting list) --
 * see CallingPlanningGridForm's own comment for the full reasoning
 * (including why gray striping was revised to this warm accent tint).
 *
 * **Columns gained real, drag-to-resize widths, 2026-12-02** (the
 * user's own request, applying Calling Planning's own mechanism to
 * every other "favorite grid format" page: "Lets do 1-4"). Same
 * `table-layout: fixed` + `<colgroup>` + `useResizableColumns`/
 * `ColumnResizeHandle` wiring -- see CallingPlanningGridForm's own
 * 2026-11-28 comment for the full reasoning. `columns` is dynamic
 * (varies by `meetingTypeSlug`, which switches via a full page
 * navigation, not client-side state, so this component always
 * remounts when it changes) -- widths are keyed and persisted per
 * `meetingTypeSlug` so Sacrament Meeting's own 3 role columns don't
 * clobber Bishopric Meeting's 4.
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
export function AssignmentGridForm({
  meetingTypeSlug,
  columns,
  rows: initialRows,
  throughDate,
  userId,
}: {
  meetingTypeSlug: MeetingTypeSlug;
  columns: GridColumn[];
  rows: GridRow[];
  /** The page's own "through" date -- part of the cache key, and what
   *  the refetch action resolves rows for. */
  throughDate: string;
  /** The signed-in account's own id, so this grid's remembered column
   *  widths are scoped per person rather than shared by whoever last
   *  touched it on the same browser -- see useResizableColumns. */
  userId?: string | null;
}) {
  const queryClient = useQueryClient();
  const queryKey = useMemo(
    () => ["assignment-grid", meetingTypeSlug, throughDate] as const,
    [meetingTypeSlug, throughDate]
  );
  const { data: rows = [], isFetching } = useQuery({
    queryKey,
    queryFn: () => fetchAssignmentRows(meetingTypeSlug, throughDate),
    initialData: initialRows,
  });

  const [dirty, setDirty] = useState(false);
  // Fields stay uncontrolled: without virtualization every row is
  // always mounted, so reading the real <form> at submit time is both
  // correct and the smallest possible change here.
  const save = useMutation({
    mutationFn: (formData: FormData) => saveAssignmentGrid(meetingTypeSlug, initialState, formData),
    onSuccess: (result) => {
      if (!result?.success) return;
      setDirty(false);
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const state = save.data ?? initialState;
  const pending = save.isPending;

  const defaultWidths = useMemo(() => {
    const result: Record<string, number> = { [MEETING_COLUMN_KEY]: MEETING_COLUMN_WIDTH };
    for (const c of columns) result[c.key] = ROLE_COLUMN_DEFAULT_WIDTH;
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- columns is stable for the life of this mounted instance (see doc comment above)
  }, [meetingTypeSlug]);
  const { widths, resizeColumn, resetColumn } = useResizableColumns<string>(
    `rotations-grid-column-widths::${meetingTypeSlug}`,
    defaultWidths,
    userId
  );
  const totalTableWidth = (widths[MEETING_COLUMN_KEY] ?? MEETING_COLUMN_WIDTH) + columns.reduce((sum, c) => sum + (widths[c.key] ?? ROLE_COLUMN_DEFAULT_WIDTH), 0);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        // Fields here are uncontrolled, so the live <form> itself is the
        // source of truth -- read it at submit time and hand it to the
        // mutation, instead of letting Next run the action directly (which
        // would revalidate this whole page).
        save.mutate(new FormData(e.currentTarget));
      }}
      onChange={() => setDirty(true)}
    >
      <div className="mt-4">
        <DualScrollbar>
        <table className="border-collapse text-sm" style={{ tableLayout: "fixed", width: totalTableWidth }}>
          <colgroup>
            <col style={{ width: widths[MEETING_COLUMN_KEY] ?? MEETING_COLUMN_WIDTH }} />
            {columns.map((c) => (
              <col key={c.key} style={{ width: widths[c.key] ?? ROLE_COLUMN_DEFAULT_WIDTH }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th className="relative py-2 pl-2 pr-4 text-left font-mono text-[10px] uppercase tracking-wider text-ink-muted/70">
                Meeting
                <ColumnResizeHandle
                  onResize={(deltaX) => resizeColumn(MEETING_COLUMN_KEY, deltaX, MIN_COLUMN_WIDTH)}
                  onReset={() => resetColumn(MEETING_COLUMN_KEY)}
                />
              </th>
              {columns.map((c) => (
                <th key={c.key} className="relative py-2 pl-2 pr-4 text-left font-mono text-[10px] uppercase tracking-wider text-ink-muted/70">
                  {c.label}
                  {c.eligibleCallings.length === 0 && (
                    <span className="mt-0.5 block normal-case tracking-normal text-danger">
                      No callings configured for this role
                    </span>
                  )}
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
              <tr key={row.meetingId} className="border-t border-rule-strong/40 even:bg-accent-soft hover:bg-accent/15">
                <td className="px-2 py-2 align-top text-xs text-ink">{formatDate(row.date)}</td>
                {columns.map((c) => {
                  const cell = row.cells[c.key];
                  return (
                    <td key={c.key} className="px-2 py-1.5 align-top">
                      <CallingCell name={`${row.meetingId}::${c.key}`} callings={c.eligibleCallings} value={cell?.callingId ?? ""} />
                    </td>
                  );
                })}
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
        {state.error && <p className="text-sm text-danger">{state.error}</p>}
        {!pending && !dirty && state.success && !state.error && (
          <p className="text-sm text-success">
            Saved.
            {state.clearedVacant
              ? ` ${state.clearedVacant} cell${state.clearedVacant === 1 ? "" : "s"} left unassigned because the selected calling currently has no holder.`
              : ""}
          </p>
        )}
        {isFetching && !pending && <p className="text-xs text-ink-muted">Refreshing&hellip;</p>}
      </div>
    </form>
  );
}
