import { useMemo, useState, useTransition } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ColumnResizeHandle } from "@/components/ColumnResizeHandle";
import { YOUTH_DEVELOPMENT_CATEGORIES } from "@/lib/data/youth-activity-constants";
import { DualScrollbar } from "@/components/DualScrollbar";
import { useResizableColumns } from "@/lib/hooks/use-resizable-columns";
import type { ClassActivityRow } from "@/lib/data/class-activity-grid-read";

const initialState: { error?: string; success?: boolean } = {};

const COLUMNS = [
  { key: "date", label: "Date" },
  { key: "title", label: "Title" },
  { key: "location", label: "Location" },
  { key: "category", label: "Category" },
  { key: "planning_group", label: "Planning Group" },
  { key: "confirmed", label: "Confirmed" },
] as const;
type ColumnKey = (typeof COLUMNS)[number]["key"];

/** First-visit-only starting widths (px) -- see
 *  CallingPlanningGridForm's own 2026-11-28 comment for the full
 *  reasoning. Title/Location/Planning Group are free text and start
 *  wider; Date/Category/Confirmed are fixed-shape and start narrow. */
const DEFAULT_COLUMN_WIDTHS: Record<ColumnKey, number> = {
  date: 120,
  title: 220,
  location: 170,
  category: 150,
  planning_group: 180,
  confirmed: 100,
};
const MIN_COLUMN_WIDTH = 72;
/** Fixed, non-resizable -- just wide enough for the Delete button,
 *  same "Delete stays fixed" precedent as every sibling grid's own
 *  trailing action column. */
const DELETE_COLUMN_WIDTH = 110;

/**
 * Delete this class's own individual activity row, 2026-10-16 (the
 * user's own report: "I am not seeing where I have the ability to
 * delete a youth activity whether it is combined or not"). Only ever
 * rendered for a row this class actually owns (`!row.isCombined` --
 * see `deleteClassActivity`'s own comment for why a Combined-sourced
 * line can't be deleted from here). A plain `type="button"` +
 * `useTransition` call, same reasoning as every other per-row action
 * button in this app's grids -- this sits inside the grid's own
 * wrapping `<form>`, and a real submit button would trigger Save All
 * Changes instead.
 */
function DeleteClassActivityButton({
  activityId,
  label,
  onDeleted,
  remove,
}: {
  activityId: string;
  label: string;
  /** Called after a confirmed delete so the grid can refetch. Needed
   *  because deleteClassActivity no longer revalidates this page --
   *  the grid owns its own rows via TanStack Query now, and a delete
   *  changes row membership, which nothing local can infer. */
  onDeleted: () => void;
  remove: (id: string) => Promise<{ success?: true; error?: string }>;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const onClick = () => {
    if (!window.confirm(`Permanently delete "${label}"? This cannot be undone.`)) return;
    setError(null);
    startTransition(async () => {
      const result = await remove(activityId);
      if (result.error) {
        setError(result.error);
        return;
      }
      onDeleted();
    });
  };

  return (
    <div className="flex flex-col items-start gap-0.5">
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        className="text-caption text-danger/70 hover:text-danger disabled:opacity-50"
      >
        {pending ? "Deleting..." : "Delete"}
      </button>
      {error && <span className="text-[10px] text-danger">{error}</span>}
    </div>
  );
}

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/**
 * One row per upcoming Wednesday for a single class -- see
 * getClassActivityGrid's own comment for how each row's starting value
 * is resolved (this class's own activity, or whichever shared Combined
 * row it attends that week). Every field stays a plain editable input
 * regardless of source, same dirty-tracking/Save-All-Changes pattern as
 * every other "favorite grid format" page in this app -- editing a
 * Combined-sourced row writes back to that same shared row (see the
 * server action's own comment), not a class-specific fork of it.
 *
 * **Confirmed checkbox, 2026-10-11** (the user's own question, right
 * after the old inline toggle was removed along with "All
 * Activities": "how do we change when an activity is tentative vs
 * non-tentative?") -- same hidden-"false"-before-the-real-checkbox
 * trick already used for Stake Business, since an unchecked box
 * submits nothing on its own.
 *
 * **Delete column, 2026-10-16** -- only shown for a row this class
 * actually owns (`!row.isCombined`), never a shared Combined row
 * (there's no real row here to point at for one of those -- a blank
 * fallback line has no `activityId` at all, and a Combined-sourced
 * line's real row belongs to the Combined page it's drawn from).
 *
 * **Columns gained real, drag-to-resize widths, 2026-12-02** (the
 * user's own request, extending the same rollout already applied to
 * Table Admin/Teaching Planning/Youth Activities/Assignment Rotations
 * to this one too: "Also apply it to the per-class activity grid").
 * Same `table-layout: fixed` + `<colgroup>` + `useResizableColumns`/
 * `ColumnResizeHandle` wiring -- see CallingPlanningGridForm's own
 * 2026-11-28 comment for the full reasoning. Widths are stored per
 * `activityClass` (`teaching-grid-column-widths`'s own equivalent for
 * this page) since this component renders one class at a time, each
 * reached by its own full page navigation.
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
export function ClassActivityGridForm({
  rows: initialRows,
  activityClass,
  throughDate,
  userId,
  fetchRows,
  saveRows,
  remove,
  preloaded = false,
}: {
  rows: ClassActivityRow[];
  activityClass: string;
  /** The page's own "through" date -- part of the cache key, and what
   *  the refetch action resolves rows for. */
  throughDate: string;
  /** The signed-in account's own id, so this grid's remembered column
   *  widths are scoped per person rather than shared by whoever last
   *  touched it on the same browser -- see useResizableColumns. */
  userId?: string | null;
  fetchRows: (className: string, through: string) => Promise<ClassActivityRow[]>;
  saveRows: (form: FormData, baseline: ClassActivityRow[]) => Promise<{ error?: string; success?: boolean }>;
  remove: (id: string) => Promise<{ success?: true; error?: string }>;
  preloaded?: boolean;
}) {
  const queryClient = useQueryClient();
  const queryKey = useMemo(
    () => ["class-activity-grid", activityClass, throughDate] as const,
    [activityClass, throughDate]
  );
  const { data: serverRows = [], isFetching } = useQuery({
    queryKey,
    queryFn: () => fetchRows(activityClass, throughDate),
    initialData: initialRows,
    refetchOnMount: !preloaded,
  });

  const [draftBase, setDraftBase] = useState<ClassActivityRow[] | null>(null);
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
      // A save here can also stamp a Combined row's content out to other
      // classes, and these rows are the same youth_activities the four
      // ActivitiesTable views cache -- so drop those too, by key prefix.
      void queryClient.invalidateQueries({ queryKey: ["youth-activities"] });
    },
  });
  const state = save.data ?? initialState;
  const pending = save.isPending;
  const { widths, resizeColumn, resetColumn } = useResizableColumns<ColumnKey>(
    `class-activity-grid-column-widths::${activityClass}`,
    DEFAULT_COLUMN_WIDTHS,
    userId
  );


  const totalTableWidth = COLUMNS.reduce((sum, c) => sum + widths[c.key], 0) + DELETE_COLUMN_WIDTH;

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
      <fieldset disabled={pending}>
      <div className="mt-4">
        <DualScrollbar>
        <table className="border-collapse text-body" style={{ tableLayout: "fixed", width: totalTableWidth }}>
          <colgroup>
            {COLUMNS.map((c) => (
              <col key={c.key} style={{ width: widths[c.key] }} />
            ))}
            <col style={{ width: DELETE_COLUMN_WIDTH }} />
          </colgroup>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.key} className="relative py-2 pl-2 pr-4 text-left font-mono text-[10px] uppercase tracking-wider text-ink-muted/70">
                  {c.label}
                  <ColumnResizeHandle
                    onResize={(deltaX) => resizeColumn(c.key, deltaX, MIN_COLUMN_WIDTH)}
                    onReset={() => resetColumn(c.key)}
                  />
                </th>
              ))}
              <th className="px-2 py-2 text-left font-mono text-[10px] uppercase tracking-wider text-ink-muted/70">Delete</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const prefix = `${row.activityDate}::${row.sourceGroupName}`;
              return (
                <tr key={JSON.stringify(row)} className="border-t border-rule-strong/40 even:bg-accent-soft hover:bg-accent/15">
                  <td className="px-2 py-2 align-top text-caption text-ink">
                    {formatDate(row.activityDate)}
                    {row.isCombined && (
                      <span className="mt-0.5 block font-mono text-[9px] uppercase tracking-wider text-accent">
                        {row.sourceGroupName}
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-1.5 align-top">
                    <input
                      type="text"
                      name={`${prefix}::title`}
                      defaultValue={row.title}
                      placeholder="Not yet planned"
                      className="w-full rounded border border-rule bg-paper px-2 py-1.5 text-caption text-ink"
                    />
                  </td>
                  <td className="px-2 py-1.5 align-top">
                    <input
                      type="text"
                      name={`${prefix}::location`}
                      defaultValue={row.location}
                      className="w-full rounded border border-rule bg-paper px-2 py-1.5 text-caption text-ink"
                    />
                  </td>
                  <td className="px-2 py-1.5 align-top">
                    <select
                      name={`${prefix}::development_category`}
                      defaultValue={row.developmentCategory}
                      className="w-full rounded border border-rule bg-paper px-2 py-1.5 text-caption text-ink"
                    >
                      <option value="">None</option>
                      {YOUTH_DEVELOPMENT_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-1.5 align-top">
                    <input
                      type="text"
                      name={`${prefix}::planning_group`}
                      defaultValue={row.planningGroup}
                      placeholder={row.isCombined ? "Which class is planning this" : ""}
                      className="w-full rounded border border-rule bg-paper px-2 py-1.5 text-caption text-ink"
                    />
                  </td>
                  <td className="px-2 py-1.5 align-top text-center">
                    <input type="hidden" name={`${prefix}::confirmed`} value="false" />
                    <input type="checkbox" name={`${prefix}::confirmed`} value="true" defaultChecked={row.confirmed} />
                  </td>
                  <td className="px-2 py-1.5 align-top">
                    {!row.isCombined && row.activityId && (
                      <DeleteClassActivityButton
                        activityId={row.activityId}
                        remove={remove}
                        label={row.title || "this activity"}
                        onDeleted={() => {
                          void queryClient.invalidateQueries({ queryKey });
                          void queryClient.invalidateQueries({ queryKey: ["youth-activities"] });
                        }}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </DualScrollbar>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button
          type="submit"
          disabled={!dirty || pending}
          className="rounded bg-accent px-4 py-2 text-body font-medium text-paper transition-colors hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? "Saving..." : "Save All Changes"}
        </button>
        {(state.error || save.isError) && <p role="alert" className="text-body text-danger">{state.error ?? "Could not save activities."}</p>}
        {!pending && !dirty && state.success && !state.error && <p className="text-body text-success">Saved.</p>}
        {isFetching && !pending && <p className="text-caption text-ink-muted">Refreshing&hellip;</p>}
      </div>
      </fieldset>
    </form>
  );
}
