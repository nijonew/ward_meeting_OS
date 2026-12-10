import { HeaderActions } from "@/src/components/HeaderActions";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getCoreRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from "@tanstack/react-table";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { decodeCreateMeetingValue, type AdminColumnConfig, type AdminOption } from "@/lib/admin/types";
import type { AdminGridData } from "@/lib/admin/table-service";
import { MeetingDatePicker } from "./MeetingDatePicker";
import { MultiSelectDropdown } from "./MultiSelectDropdown";
import { ColumnFilterDropdown } from "@/components/ColumnFilterDropdown";
import { ColumnResizeHandle } from "@/components/ColumnResizeHandle";
import { DualScrollbar } from "@/components/DualScrollbar";
import { usePersistedSortFilter } from "@/lib/hooks/use-persisted-sort-filter";
import { useResizableColumns } from "@/lib/hooks/use-resizable-columns";
import { MULTI_SELECT_SEPARATOR } from "@/lib/data/announcement-constants";

/** Only sizes rows the virtualizer hasn't rendered yet; rows that ARE
 *  rendered get measured for real, because heights vary a lot here
 *  (textareas, multi-selects, image thumbnails). */
const ESTIMATED_ROW_HEIGHT = 56;

/** A row with any pending draft merged in, plus the untouched original
 *  kept alongside so sorting can compare committed values while
 *  filtering compares live ones. */
type GridRow = AdminRow & { __committed: AdminRow };

/**
 * Parses a "multi_select" column's stored, joined string back into
 * individual selections -- see types.ts's own doc comment on this
 * column type for the ordering assumption this relies on (always
 * correct for data saved through the real submit form; a hand-typed
 * legacy value could parse incompletely, never destructively, since
 * nothing writes back until Save is clicked on that row). Walking
 * `options` in their own fixed order and peeling one match at a time
 * off the front of `remaining` -- rather than a naive split on the
 * separator -- is what lets an option whose own label happens to
 * contain the separator (e.g. this app's real "Ward Communications
 * (Printed, Weekly Email, Social Media, etc.)" audience value) still
 * parse correctly instead of fracturing into nonsense fragments.
 */
function parseMultiSelectValue(raw: unknown, options: AdminOption[]): string[] {
  const str = raw == null ? "" : String(raw);
  if (!str) return [];
  const selected: string[] = [];
  let remaining = str;
  for (const opt of options) {
    if (remaining === opt.value) {
      selected.push(opt.value);
      remaining = "";
      break;
    }
    if (remaining.startsWith(`${opt.value}${MULTI_SELECT_SEPARATOR}`)) {
      selected.push(opt.value);
      remaining = remaining.slice(opt.value.length + MULTI_SELECT_SEPARATOR.length);
    }
  }
  return selected;
}

/** The literal placeholder committed when "Other" is picked with
 *  nothing typed yet, matching this app's own announcement submission
 *  form's identical fallback (`resolveOtherRadio`, app/submit/actions.ts)
 *  -- so a "select_with_other" value saved from either place reads the
 *  same way everywhere else in the app that already expects it. */
const OTHER_SENTINEL = "Other";

export type AdminRow = Record<string, unknown> & { id: string };
type ActionResult = { success?: true; error?: string };

/** Loose equality for two "row of raw column values" objects -- used
 *  by the "Duplicate" feature below to tell whether a duplicated row
 *  has actually been changed since it was made. `undefined` (a column
 *  never touched on either side) and `null`/`""` are all treated as
 *  "nothing there," so a never-filled-in field on one side can't read
 *  as "different" from an explicit empty value on the other. */
function recordsEqual(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const av = a[k] ?? null;
    const bv = b[k] ?? null;
    if ((av === "" ? null : av) !== (bv === "" ? null : bv)) return false;
  }
  return true;
}

/** Nulls/blanks always sort last regardless of direction -- a common
 *  enough convention that "reversing" a sort doesn't also mean hunting
 *  for blanks at the top. Everything is compared as the same display
 *  text `cellText` resolves (see below), via a locale-aware string
 *  compare with numeric awareness ("2" < "10"). */
function compareValues(a: string, b: string): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/** `w-full` with no min/max of its own, 2026-12-02 (see this file's own
 *  "drag-to-resize" comment below) -- the column's own `<col>` width is
 *  now the one thing that actually varies, matching
 *  CallingPlanningGridForm's identical simplification: a second, fixed
 *  width tier would only fight the resize the moment a column's
 *  dragged width disagreed with it. */
const INPUT_CLASS = "w-full rounded border border-rule bg-paper px-2 py-1 text-caption text-ink";

/** First-visit-only starting width (px) for a column, by type -- see
 *  CallingPlanningGridForm's own 2026-11-28 comment for the full
 *  "drag-to-resize" reasoning. Unlike that grid's own fixed, hand-
 *  picked per-column map, this one has to produce a reasonable default
 *  for ANY table's column config (Table Admin covers ~20 tables, each
 *  with its own column set), so it goes by column *type* instead:
 *  short, fixed-shape fields (checkboxes, dates, numbers) start narrow,
 *  free-text/select/lookup fields start wider. */
function defaultWidthForColumn(column: AdminColumnConfig): number {
  if (column.type === "boolean") return column.booleanAsText ? 130 : 90;
  if (column.type === "presence_indicator") return 120;
  if (column.type === "date" || column.type === "time") return 150;
  if (column.type === "number") return 110;
  if (column.type === "multi_select") return 220;
  if (column.type === "long_text" || (column.type === "text" && column.wrap)) return 260;
  if (column.type === "image") return 170;
  if (column.type === "reverse_lookup") return 200;
  return 190;
}
const MIN_COLUMN_WIDTH = 90;
/** Fixed, non-resizable -- wide enough for "Duplicate" next to
 *  "Delete"/"Archive" on an existing row (2026-12-03; was 90px when it
 *  held only one button), or "Add" on the trailing blank one. */
const ACTION_COLUMN_WIDTH = 150;

/**
 * Generic spreadsheet-style grid for one table: every row's cells are
 * editable inline, one "Save All Changes" button (below the table)
 * saves every edited row at once, "Delete" asks for confirmation and
 * acts immediately (unrelated to Save -- same as every other grid in
 * this app), and a blank row at the bottom adds a new one. Which
 * columns exist and how each renders (text/select/FK dropdown/etc.)
 * comes entirely from the table's AdminColumnConfig -- this component
 * has no per-table logic of its own.
 *
 * **One "Save All Changes" button, not one per row, 2026-10-30** (the
 * user's own request: "I would like to have a save all changes button
 * on all pages with tables rather than row-by-row saving"). This was
 * the one grid left with a per-row Save button -- every sibling
 * "favorite grid format" page (Assignment Rotations, Calling Planning,
 * Teaching Calendar, Youth Activities, Calling Features, Assign
 * Callings) already saves everything at once. Since this component is
 * shared by every `/admin/[table]` page *and* Manage Announcements
 * (`/announcements`) and Music Planning (`/music`), this one change
 * covers all of them. `saveAll()` sends every dirty row's own `onUpdate`
 * call concurrently (`Promise.all` -- each is still its own request,
 * since `onUpdate` takes one row at a time; batching them into a single
 * server-side call would mean changing that prop's contract across all
 * three callers, out of scope for what was asked), clears drafts only
 * for the rows that actually succeeded, and -- matching the
 * Calling-Planning save-failure fix from earlier the same day -- never
 * lets one row's failure discard another row's successful save: a
 * mixed result reports "Saved N of M; row(s) failed: ..." rather than
 * aborting or silently losing anything.
 *

 * **Sort/filter/zebra striping extended to every Table Admin table,
 * 2026-10-12** (the user's own request: "Can we also get the zebra
 * striping, sorting, and filtering on all tables in table admin?").
 * This grid already had click-to-sort headers (2026-09-08); filtering
 * (the same Excel/Sheets-style `ColumnFilterDropdown` checklist every
 * other "favorite grid format" page already uses) and zebra striping
 * (keyed to visible row position, not DOM position -- see
 * CallingPlanningGridForm's own comment for why `:nth-child`-based
 * striping breaks once a filter hides rows) are new. Sort/filter are
 * persisted to localStorage per table (`usePersistedSortFilter`, keyed
 * by `table`) for the same reason the sibling grids already do --
 * matches this app's own established convention rather than leaving
 * Table Admin as the one place sort/filter resets on every refresh.
 *
 * Sort uses each row's *committed* value only (not an in-progress,
 * unsaved edit) so sorting never jumps a row out from under someone
 * mid-edit -- same rule CallingPlanningGridForm already established.
 * Filtering, by contrast, reacts live to `drafts` (already tracked in
 * this component's own React state, unlike the sibling grids' plain
 * uncontrolled inputs) -- editing a cell to a value the active filter
 * excludes hides that row immediately, matching Calling Planning's own
 * "if I move something to complete I'd like that row to disappear"
 * behavior.
 *
 * **Columns gained real, drag-to-resize widths, 2026-12-02** (the
 * user's own request, applying Calling Planning's own mechanism to
 * every other "favorite grid format" page: "Lets do 1-4" -- this was
 * item 1, the single biggest win, since it's one component behind
 * ~20 `/admin/<table>` pages plus Manage Announcements and Music
 * Planning). Same `table-layout: fixed` + `<colgroup>` +
 * `useResizableColumns`/`ColumnResizeHandle` wiring -- see
 * CallingPlanningGridForm's own 2026-11-28 comment for the full
 * reasoning. The one real difference from that grid: Calling Planning
 * hand-picks a starting width per column since it only ever has the
 * same 7; this component has to produce a sane default for ANY
 * table's column config, so `defaultWidthForColumn` picks one by
 * column *type* instead (see that function's own comment). Widths are
 * persisted per table (`table-admin-<table>-column-widths`), matching
 * this component's own existing per-table sort/filter key.
 *
 * **"Duplicate," 2026-12-03** (the user's own request, generalizing
 * what was just built for Calling Planning: "add it to at least
 * announcements" -- since this one component is shared by every
 * `/admin/<table>` page *and* Manage Announcements *and* Music
 * Planning, building it here covers all of them at once). Unlike
 * Calling Planning's own bespoke array of pending rows (that grid has
 * a fixed 7-field shape to build a real insert action against; this
 * one serves ~20 tables with completely different column sets), this
 * reuses the trailing blank "Add a row" line this component already
 * had: "Duplicate" on any row just pre-fills that same `newRow` state
 * with a copy of the clicked row's current values instead of leaving
 * it blank, and remembers that starting snapshot (`duplicatedFrom`) so
 * "Add" can tell whether anything's actually changed since. Clicking
 * "Add" with nothing changed is a no-op (a caution note, not an
 * error) -- the exact "can't be saved unless a change is made"
 * constraint the user asked for, with no new array of pending rows,
 * no new save-splitting logic, and no change to `onInsert`'s own
 * contract. Only one row can be "being duplicated" at a time, same as
 * this grid's own pre-existing one-blank-row-at-a-time Add design --
 * duplicating a second row while one is already pending (unsaved)
 * just replaces it, nothing having been persisted either way.
 */
export function AdminTableEditor({
  table,
  columns,
  rows: initialRows,
  fkOptions,
  scopedFkOptions: initialScopedFkOptions,
  reverseLookupValues: initialReverseLookupValues,
  fetchRows,
  onUpdate,
  onInsert,
  onDelete,
  deleteLabel,
  cacheScope,
  userId,
}: {
  table: string;
  columns: AdminColumnConfig[];
  rows: AdminRow[];
  fkOptions: Record<string, AdminOption[]>;
  /** Per-column, per-scope-value option overrides -- see AdminColumnConfig.scopedBy. */
  scopedFkOptions?: Record<string, Record<string, AdminOption[]>>;
  /** Per-column, per-row display text for a reverse_lookup column --
   *  see AdminColumnConfig.reverseLookup. */
  reverseLookupValues?: Record<string, Record<string, string>>;
  /** This grid's own read action, used as a TanStack Query `queryFn`
   *  so navigating back here is a cache hit and a save no longer needs
   *  a full server re-render of the page (2026-12-02). Passed in rather
   *  than imported because the three pages that render this component
   *  gate on three different features -- see
   *  app/admin/[table]/query-actions.ts and its two siblings. Mirrors
   *  how onUpdate/onInsert/onDelete are already supplied. */
  fetchRows: (table: string) => Promise<AdminGridData>;
  onUpdate: (table: string, id: string, patch: Record<string, unknown>) => Promise<ActionResult>;
  onInsert: (table: string, patch: Record<string, unknown>) => Promise<ActionResult>;
  onDelete: (table: string, id: string) => Promise<ActionResult>;
  /** "Delete" by default -- pass "Archive" for a table whose `onDelete`
   *  actually archives instead of truly deleting (2026-10-30, see
   *  AdminTableConfig.archiveRpc), so the button is honest about what
   *  clicking it actually does. */
  deleteLabel?: string;
  cacheScope?: string;
  /** The signed-in account's own id, so this table's remembered
   *  sort/filter is scoped per person rather than shared by whoever
   *  last touched it on the same browser -- see usePersistedSortFilter. */
  userId?: string | null;
}) {
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => ["admin-grid", table, cacheScope] as const, [table, cacheScope]);

  // The server render's own rows seed the cache, so first paint costs
  // exactly what it did before. After that, returning to this table is
  // a cache hit with a background revalidate, and a mutation updates
  // the cache directly instead of going through revalidatePath -> full
  // server re-render (rows + every column's live options + every
  // foreign-key option list + reverse lookups) on every single save.
  const initialData = useMemo(
    () =>
      ({
        rows: initialRows,
        scopedFkOptions: initialScopedFkOptions ?? {},
        reverseLookupValues: initialReverseLookupValues ?? {},
      }) satisfies AdminGridData,
    [initialRows, initialScopedFkOptions, initialReverseLookupValues]
  );
  const { data: gridData, isFetching } = useQuery({
    queryKey,
    queryFn: () => fetchRows(table),
    initialData,
    refetchOnMount: cacheScope ? false : true,
  });
  const { rows, scopedFkOptions, reverseLookupValues } = gridData;

  const [drafts, setDrafts] = useState<Record<string, Record<string, unknown>>>({});
  const [newRow, setNewRow] = useState<Record<string, unknown>>({});
  // Set only while `newRow` was populated by "Duplicate," never by a
  // genuinely blank "Add a row" -- the snapshot `newRow` is compared
  // against before an Add is actually allowed to insert anything. See
  // this component's own 2026-12-03 doc comment above.
  const [duplicatedFrom, setDuplicatedFrom] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A distinct, non-error tone for "this duplicate hasn't changed yet"
  // -- nothing went wrong, there's just nothing to save.
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(null);
  // Set only on a fully successful Save All Changes; cleared the
  // instant any field is edited again (setValue/setNewRowValue), same
  // "Saved." lifecycle every other grid in this app already uses.
  const [justSaved, setJustSaved] = useState(false);
  // Explicit pending flag rather than useTransition (2026-12-02
  // bugfix, found in a browser against real data).
  //
  // These three mutations call Server Actions, and this component used
  // to drive its "Saving..." state from useTransition's isPending. A
  // Server Action invoked inside a transition keeps that transition
  // pending until Next applies the server's router update -- and once
  // revalidatePath was removed from updateRow/insertRow/deleteRow (so a
  // save would stop re-rendering the whole page), those actions
  // revalidate nothing at all, leaving no update to settle it. The save
  // succeeded in 825ms and the button sat on "Saving..." forever.
  //
  // Owning the flag directly makes the button's state depend only on
  // whether our own async work has finished, not on Next's router
  // machinery. (The other rebuilt grids avoid this by using TanStack's
  // useMutation, which owns its own isPending the same way.)
  const [pending, setPending] = useState(false);
  const run = (fn: () => Promise<void>) => {
    setPending(true);
    void fn().finally(() => setPending(false));
  };
  const { sort, setSort, filters, setFilters } = usePersistedSortFilter<string>(`table-admin-${table}-sort-filter`, userId);
  // Per-column drag-to-resize widths, persisted the same way -- see
  // this component's own 2026-12-02 doc comment above. `columns` is
  // stable for the life of this mounted instance (switching tables
  // navigates to a different /admin/[table] URL, which remounts this
  // component), so a fresh `defaultWidths` object each render is fine
  // -- useResizableColumns only ever reads it once, at mount.
  const defaultWidths = useMemo(
    () => Object.fromEntries(columns.map((c) => [c.column, defaultWidthForColumn(c)])),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- columns is stable for the life of this mounted instance (see comment above)
    [table]
  );
  const { widths, resizeColumn, resetColumn } = useResizableColumns<string>(
    `table-admin-${table}-column-widths`,
    defaultWidths,
    userId
  );
  const totalTableWidth = columns.reduce((sum, c) => sum + (widths[c.column] ?? defaultWidthForColumn(c)), 0) + ACTION_COLUMN_WIDTH;
  const anyDirty = Object.keys(drafts).length > 0;

  const toggleSort = (columnKey: string) => {
    setSort((prev) => {
      if (!prev || prev.key !== columnKey) return { key: columnKey, direction: "asc" };
      if (prev.direction === "asc") return { key: columnKey, direction: "desc" };
      return null; // third click clears the sort, back to server/insertion order
    });
  };

  // `rows` comes from the TanStack Query cache above, not straight from
  // props: onUpdate/onInsert/onDelete no longer revalidate this route
  // (that was the whole point -- a save used to force a full server
  // re-render of the page), so this component keeps its own cache in
  // step instead. See saveAll/removeRow/addRow below.
  const valueFor = (row: AdminRow, column: string) => drafts[row.id]?.[column] ?? row[column];

  // Resolves any column's value to the display text sort/filter/the
  // column-filter checklist all compare against -- select/foreign_key
  // resolve to their option's label (sorting/filtering by raw UUID
  // would be meaningless), reverse_lookup reads the precomputed map
  // (it has no real column on this row to draft at all), boolean
  // becomes Yes/No, everything else is just its string form.
  const resolveDisplayText = (column: AdminColumnConfig, raw: unknown, row: AdminRow): string => {
    if (column.type === "reverse_lookup") {
      return reverseLookupValues?.[column.column]?.[row.id] ?? "";
    }
    if (column.type === "presence_indicator") {
      return raw ? column.presenceIndicator?.trueLabel ?? "Yes" : column.presenceIndicator?.falseLabel ?? "No";
    }
    // A booleanAsText column stores plain text ("youth"/"adult"), not a
    // real boolean -- any non-empty string would otherwise read as
    // truthy and sort/filter as "Yes" regardless of its actual value.
    if (column.type === "boolean" && !column.booleanAsText) return raw ? "Yes" : "No";
    if (column.type === "select" || column.type === "select_with_other" || column.type === "foreign_key") {
      const opts = column.type === "foreign_key" ? (fkOptions[column.column] ?? []) : (column.options ?? []);
      const label = opts.find((o) => o.value === String(raw))?.label;
      // select_with_other falls through to the raw text below when no
      // fixed option matches (a genuine "Other" answer) -- unlike plain
      // "select"/"foreign_key", where that would mean stale/bad data.
      if (label) return label;
    }
    if (raw === null || raw === undefined || raw === "") return "";
    return String(raw);
  };

  // Committed (last-saved) display text -- used for sorting and for the
  // column-filter dropdown's own list of distinct values, so neither
  // jumps around while a cell is mid-edit.
  const cellText = (row: AdminRow, column: AdminColumnConfig): string => resolveDisplayText(column, row[column.column], row);
  // Draft-aware display text -- used for filter *matching*, so editing a
  // cell to a value the active filter excludes hides that row right
  // away (matches CallingPlanningGridForm's own live-filter behavior).
  const liveCellText = (row: AdminRow, column: AdminColumnConfig): string =>
    resolveDisplayText(column, valueFor(row, column.column), row);

  // Rows with any pending draft already merged in, plus the untouched
  // original alongside for sorting. This is what TanStack Table sorts,
  // filters and renders -- its identity changes whenever a draft
  // changes, which is what makes the filter react to an in-progress
  // edit (see this component's own note on live vs. committed below).
  //
  // Merging rather than reading through the old `valueFor` helper also
  // fixes a real if narrow bug: `drafts[id]?.[col] ?? row[col]` sends a
  // deliberate null draft (what a specialOptions pick sets) straight
  // back to the committed value, because `null ?? x` is `x`. A spread
  // applies the null correctly.
  const gridRows = useMemo<GridRow[]>(
    () =>
      rows.map((row) => {
        const d = drafts[row.id];
        return d ? ({ ...row, ...d, __committed: row } as GridRow) : ({ ...row, __committed: row } as GridRow);
      }),
    [rows, drafts]
  );

  const tanstackColumns = useMemo<ColumnDef<GridRow>[]>(
    () =>
      columns.map((c) => ({
        id: c.column,
        accessorFn: (row: GridRow) => cellText(row, c),
        sortingFn: (a, b) => compareValues(cellText(a.original.__committed, c), cellText(b.original.__committed, c)),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cellText closes over fkOptions/reverseLookupValues, both already deps
    [columns, fkOptions, reverseLookupValues]
  );

  // Memoized, and that is load-bearing rather than tidiness (2026-12-02
  // bugfix, found in a browser). Passing a freshly-built `state` object
  // to useReactTable on every render puts the component into a render
  // loop -- roughly 1600 renders/second here, with no error and no
  // React warning. The loop starves React's passive effects, so every
  // useEffect in the component effectively stops running, which is how
  // this surfaced: sort/filter silently stopped persisting to
  // localStorage, because usePersistedSortFilter's restore and save
  // effects never ran. `data` and `columns` were already memoized (the
  // two stability requirements TanStack documents); `state` needs the
  // same treatment and is easy to miss.
  //
  // Sort state itself stays owned by usePersistedSortFilter
  // (localStorage, per account) and driven by toggleSort below -- this
  // grid's saved format predates the rebuild and is deliberately
  // unchanged.
  const tableState = useMemo(
    () => ({ sorting: (sort ? [{ id: sort.key, desc: sort.direction === "desc" }] : []) as SortingState }),
    [sort]
  );
  const tableInstance = useReactTable({
    data: gridRows,
    columns: tanstackColumns,
    state: tableState,
    // No pagination, expansion or grouping in this grid, and these
    // auto-resets MUST be off because `state` here is controlled with no
    // `on*Change` writer (sort/filter are owned by usePersistedSortFilter).
    // TanStack's auto-reset features write state back through
    // `onStateChange`, which lands in the table's own internal useState;
    // with the external state unchanged the next render resets again, so
    // the component re-renders forever. That loop starves React's passive
    // effects, so every useEffect in the component stops running.
    //
    // Measured 2026-12-02: with a saved sort restored, /admin/hymnal_songs
    // (699 rows) never ran a single effect for 30s+ and the sort never
    // applied; with `autoResetAll: false` it sorts and persists correctly.
    // It only bites when sorting is actually ACTIVE, which is why the
    // unsorted case looked fine and this took a second pass to find.
    autoResetAll: false,
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  // Every distinct value per column, across the whole (unsorted,
  // unfiltered) dataset -- what each column's own filter dropdown
  // offers, independent of any other column's active filter (matching
  // Excel's own AutoFilter).
  const columnValues = useMemo(() => {
    const result: Record<string, string[]> = {};
    for (const c of columns) {
      result[c.column] = [...new Set(rows.map((r) => cellText(r, c)))];
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cellText closes over fkOptions/reverseLookupValues already in deps
  }, [rows, columns, fkOptions, reverseLookupValues]);

  // Filtering is applied here, over TanStack's sorted row model, rather
  // than through its own getFilteredRowModel. The reason is that these
  // filters compare RESOLVED, DRAFT-AWARE display text against an
  // exclusion set, and doing it as a plain pass over the sorted rows
  // keeps that obviously correct and naturally reactive to an
  // in-progress edit. Sorting deliberately uses committed values
  // (above) so a cell edit never resorts the table mid-edit, while
  // filtering uses live ones so editing a cell to an excluded value
  // hides the row right away -- both pre-existing, deliberate rules.
  //
  // Rows are no longer kept mounted-but-hidden to protect an edit in a
  // row a filter just hid: drafts live in React state, not in the DOM,
  // so a row leaving the render tree can't lose anything. That is also
  // what makes virtualization safe here.
  // Deliberately NOT memoized (2026-12-02 bugfix). This was a useMemo
  // whose dependency list left out `sort`, and because TanStack returns
  // a STABLE table instance, the memo never recomputed when the sort
  // changed -- it kept handing back the previously sorted rows, so
  // clicking a column header updated the header arrow and localStorage
  // but never reordered anything. tsc, eslint and next build all passed;
  // only clicking it in a browser found it -- and the exhaustive-deps
  // suppression comment that used to sit on that line is precisely what
  // hid the warning which would otherwise have caught it.
  //
  // getRowModel() is already memoized inside TanStack and the filter is
  // one O(n) pass over a few hundred rows, so computing this every
  // render costs nothing and removes the whole stale-memo footgun.
  const visibleRows = tableInstance.getRowModel().rows.filter((r) =>
    columns.every((c) => {
      const excluded = filters[c.column];
      return excluded == null || !excluded.has(liveCellText(r.original, c));
    })
  );

  /** Real FK choices for a column, narrowed to this row's scope if the
   *  column declares scopedBy, plus any config-defined pseudo-choices. */
  const optionsFor = (column: AdminColumnConfig, row: AdminRow | null): AdminOption[] => {
    let base: AdminOption[];
    if (column.type === "select" || column.type === "select_with_other" || column.type === "multi_select") {
      base = column.options ?? [];
    } else if (column.scopedBy && row) {
      const scopeValue = valueFor(row, column.scopedBy.scopeColumn);
      base = scopedFkOptions?.[column.column]?.[String(scopeValue)] ?? fkOptions[column.column] ?? [];
    } else {
      base = fkOptions[column.column] ?? [];
    }
    return column.specialOptions ? [...base, ...column.specialOptions] : base;
  };

  // A specialOptions pick (e.g. "Previously Vacant") isn't a real foreign
  // key value: it sets this column to null and merges its `patch` into
  // the rest of the row, in one save.
  const resolveSpecial = (column: AdminColumnConfig, value: unknown) =>
    typeof value === "string" ? column.specialOptions?.find((o) => o.value === value) : undefined;

  const setValue = (row: AdminRow, column: AdminColumnConfig, value: unknown) => {
    const special = resolveSpecial(column, value);
    setJustSaved(false);
    setDrafts((prev) => ({
      ...prev,
      [row.id]: { ...(prev[row.id] ?? {}), [column.column]: special ? null : value, ...(special?.patch ?? {}) },
    }));
  };

  const setNewRowValue = (column: AdminColumnConfig, value: unknown) => {
    const special = resolveSpecial(column, value);
    setJustSaved(false);
    setDuplicateNotice(null);
    setNewRow((prev) => ({ ...prev, [column.column]: special ? null : value, ...(special?.patch ?? {}) }));
  };

  /**
   * Saves every dirty row at once. Each row's `onUpdate` call still
   * goes out as its own request (see this component's own top comment
   * for why), run concurrently rather than one-at-a-time for speed --
   * but a failure on one row never discards another row's success:
   * drafts are cleared only for the ids that actually saved, and any
   * failures are reported together rather than the first one aborting
   * the rest (the exact bug class just fixed in Calling Planning's own
   * grid save, applied here too).
   */
  const saveAll = () => {
    const dirtyIds = Object.keys(drafts);
    if (dirtyIds.length === 0) return;
    setError(null);
    setJustSaved(false);
    run(async () => {
      const outcomes = await Promise.all(
        dirtyIds.map(async (id) => ({ id, result: await onUpdate(table, id, drafts[id]) }))
      );
      const succeededIds = outcomes.filter((o) => !o.result.error).map((o) => o.id);
      const failures = outcomes.filter((o) => o.result.error).map((o) => o.result.error as string);

      if (succeededIds.length > 0) {
        // Merge what just saved straight into the cache. Nothing waits
        // on a server re-render: the rows on screen are already right.
        queryClient.setQueryData<AdminGridData>(queryKey, (old) =>
          old
            ? {
                ...old,
                rows: old.rows.map((r) => (succeededIds.includes(r.id) ? { ...r, ...drafts[r.id] } : r)),
              }
            : old
        );

        // Refetch ONLY when the server may have stored something the
        // merge above couldn't predict (2026-12-02, after measuring).
        // An unconditional refetch here roughly doubled the cost of
        // every save: the real server log showed updateRow at 504ms
        // followed by fetchAdminGridData at 9.5s, for data the client
        // already had.
        //
        // The one case that genuinely needs it: a `createIfMissing`
        // calendar column submits a "create this meeting" token, and
        // updateAdminRow's own resolvePendingMeetingCreations turns that
        // into a real meeting id server-side -- so the stored value is
        // NOT what we merged.
        const serverMayHaveResolvedValues = succeededIds.some((id) =>
          Object.values(drafts[id] ?? {}).some((v) => decodeCreateMeetingValue(v) !== null)
        );

        setDrafts((prev) => {
          const next = { ...prev };
          for (const id of succeededIds) delete next[id];
          return next;
        });
        if (serverMayHaveResolvedValues) void queryClient.invalidateQueries({ queryKey });
      }

      if (failures.length > 0) {
        const uniqueFailures = Array.from(new Set(failures));
        setError(
          succeededIds.length > 0
            ? `Saved ${succeededIds.length} of ${dirtyIds.length} row(s). ${failures.length} failed: ${uniqueFailures.join("; ")}`
            : uniqueFailures.join("; ")
        );
      } else {
        setJustSaved(true);
      }
    });
  };

  const removeRow = (row: AdminRow) => {
    const confirmMessage =
      deleteLabel === "Archive" ? "Archive this row? It moves off this list but isn't deleted." : "Delete this row? This cannot be undone.";
    if (!window.confirm(confirmMessage)) return;
    setError(null);
    run(async () => {
      const result = await onDelete(table, row.id);
      if (result.error) {
        setError(result.error);
        return;
      }
      // Drop it from the cache straight away, then confirm in the
      // background -- a delete changes row membership, which a draft
      // merge can't express.
      queryClient.setQueryData<AdminGridData>(queryKey, (old) =>
        old ? { ...old, rows: old.rows.filter((r) => r.id !== row.id) } : old
      );
      void queryClient.invalidateQueries({ queryKey });
    });
  };

  const addRow = () => {
    setError(null);
    // The one real constraint "Duplicate" adds: a row that was
    // pre-filled from another row, and hasn't been changed since,
    // isn't inserted at all -- left exactly as it is, so nothing typed
    // is lost and a retry after an actual edit works the same way.
    // A genuinely blank "Add a row" (duplicatedFrom null) is completely
    // unaffected -- this check never runs for it.
    if (duplicatedFrom && recordsEqual(newRow, duplicatedFrom)) {
      setDuplicateNotice("Nothing's changed yet -- edit a field before adding this duplicate.");
      return;
    }
    setDuplicateNotice(null);
    run(async () => {
      const result = await onInsert(table, newRow);
      if (result.error) {
        setError(result.error);
        return;
      }
      setNewRow({});
      setDuplicatedFrom(null);
      // An insert's real row (its generated id, any database default,
      // its reverse-lookup text) only exists server-side, so unlike a
      // save or a delete there's nothing meaningful to merge -- refetch
      // this one query instead. Still far cheaper than re-rendering the
      // whole page.
      void queryClient.invalidateQueries({ queryKey });
    });
  };

  /**
   * Pre-fills the trailing blank "Add a row" line with a copy of the
   * clicked row's CURRENT (draft-applied) values, and remembers that
   * starting point in `duplicatedFrom` so `addRow` can tell whether
   * anything's actually changed since. Skips `reverse_lookup`/
   * `presence_indicator` columns -- neither is a real editable field on
   * `newRow` to begin with (see their own branches in the render below),
   * and copying a `presence_indicator` column's raw value (e.g. a
   * login link) onto a brand-new row would carry over something that
   * shouldn't just follow from being a copy of this one.
   */
  const duplicateRow = (row: AdminRow) => {
    const snapshot: Record<string, unknown> = {};
    for (const c of columns) {
      if (c.type === "reverse_lookup" || c.type === "presence_indicator") continue;
      snapshot[c.column] = valueFor(row, c.column);
    }
    setError(null);
    setDuplicateNotice(null);
    setJustSaved(false);
    setNewRow(snapshot);
    setDuplicatedFrom(snapshot);
  };

  const cancelDuplicate = () => {
    setNewRow({});
    setDuplicatedFrom(null);
    setDuplicateNotice(null);
  };

  // --- Virtualization -------------------------------------------------
  // Window-scrolled: these pages have never had their own vertical
  // scroll area, and adding one would change the layout and fight
  // DualScrollbar's horizontal strip.
  //
  // Removed and then restored on 2026-12-02, which is worth recording so
  // nobody re-runs the dead end. Virtualizing this grid was blamed for a
  // bug where restoring a saved SORT made the component stop running
  // effects entirely, on the theory that TanStack Virtual caches measured
  // row heights by INDEX and sorting changes which row sits at each
  // index. That theory was tested and is false: with Virtual removed,
  // /admin/hymnal_songs (699 rows, every one mounted) failed in exactly
  // the same way. The real cause was `autoResetAll` -- see the note on
  // the useReactTable call above -- and once that was fixed, a
  // still-virtualized grid (/calling-planning) restored a saved sort
  // correctly with 13 of 123 rows mounted. So this is safe, and it is
  // back.
  const tbodyRef = useRef<HTMLTableSectionElement>(null);
  // A REF, not state -- see CallingPlanningTable's own full note on this.
  // Short version: the virtualizer is one mutable instance whose options
  // are re-applied every render, so a React state value here lets two
  // renders with different snapshots pull it two ways and notify each
  // other in a loop, which also starves every useEffect in the
  // component. A ref has no snapshots. The counter only schedules ONE
  // re-render after the first measurement, guarded so an unchanged value
  // can never fire it.
  const scrollMarginRef = useRef(0);
  const [, bumpAfterMeasure] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    const el = tbodyRef.current;
    if (!el) return;
    const measure = () => {
      const next = el.getBoundingClientRect().top + window.scrollY;
      if (next === scrollMarginRef.current) return;
      scrollMarginRef.current = next;
      bumpAfterMeasure();
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const virtualizer = useWindowVirtualizer({
    count: visibleRows.length,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: 6,
    scrollMargin: scrollMarginRef.current,
  });

  const virtualRows = virtualizer.getVirtualItems();
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start - virtualizer.options.scrollMargin : 0;
  const paddingBottom =
    virtualRows.length > 0 ? virtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end : 0;

  return (
    <div className="rounded border border-rule bg-surface p-6">
      <DualScrollbar>
      <table className="text-body" style={{ tableLayout: "fixed", width: totalTableWidth }}>
        <colgroup>
          {columns.map((c) => (
            <col key={c.column} style={{ width: widths[c.column] ?? defaultWidthForColumn(c) }} />
          ))}
          <col style={{ width: ACTION_COLUMN_WIDTH }} />
        </colgroup>
        <thead>
          <tr className="border-b border-rule text-left font-body text-mono-label uppercase text-ink-muted/70">
            {columns.map((c) => (
              <th key={c.column} className="relative pb-2 pr-4">
                <div className="flex items-center">
                  <button
                    type="button"
                    onClick={() => toggleSort(c.column)}
                    className="flex items-center gap-1 hover:text-ink"
                    title="Sort by this column"
                  >
                    {c.label}
                    <span className="w-2.5 text-[9px]">
                      {sort?.key === c.column ? (sort.direction === "asc" ? "▲" : "▼") : ""}
                    </span>
                  </button>
                  <ColumnFilterDropdown
                    values={columnValues[c.column] ?? []}
                    excluded={filters[c.column] ?? null}
                    onChange={(next) => setFilters((prev) => ({ ...prev, [c.column]: next }))}
                  />
                </div>
                <ColumnResizeHandle
                  onResize={(deltaX) => resizeColumn(c.column, deltaX, MIN_COLUMN_WIDTH)}
                  onReset={() => resetColumn(c.column)}
                />
              </th>
            ))}
            <th className="pb-2" />
          </tr>
        </thead>
        <tbody ref={tbodyRef}>
          {/* Spacer rows stand in for the height of the rows above and
              below the rendered window. Keeping the real <table> and its
              <colgroup> intact this way is what preserves the
              drag-to-resize column widths -- absolutely positioning each
              row would take them out of the table's fixed layout. */}
          {paddingTop > 0 && (
            <tr aria-hidden="true">
              <td colSpan={columns.length + 1} style={{ height: paddingTop, padding: 0, border: 0 }} />
            </tr>
          )}
          {virtualRows.map((virtualRow) => {
            const row = visibleRows[virtualRow.index].original;
            return (
            <tr
              key={row.id}
              data-index={virtualRow.index}
              ref={virtualizer.measureElement}
              className={[
                "border-b border-rule-strong/40 align-top hover:bg-accent/15",
                virtualRow.index % 2 === 1 ? "bg-accent-soft" : "",
              ].join(" ")}
            >
              {columns.map((c) => (
                <td key={c.column} className="py-2 pr-3">
                  {c.type === "reverse_lookup" ? (
                    <span className="block w-full whitespace-normal break-words text-caption text-ink-muted">
                      {reverseLookupValues?.[c.column]?.[row.id] || "—"}
                    </span>
                  ) : c.type === "presence_indicator" ? (
                    <span className="block text-caption text-ink-muted">{cellText(row, c) || "—"}</span>
                  ) : (
                    <AdminCellInput
                      column={c}
                      value={row[c.column]}
                      options={optionsFor(c, row)}
                      onChange={(v) => setValue(row, c, v)}
                    />
                  )}
                </td>
              ))}
              <td className="whitespace-nowrap py-2">
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => duplicateRow(row)}
                    className="text-caption text-ink-muted hover:text-ink"
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => removeRow(row)}
                    className="text-caption text-danger/70 hover:text-danger"
                  >
                    {deleteLabel ?? "Delete"}
                  </button>
                </span>
              </td>
            </tr>
            );
          })}
          {paddingBottom > 0 && (
            <tr aria-hidden="true">
              <td colSpan={columns.length + 1} style={{ height: paddingBottom, padding: 0, border: 0 }} />
            </tr>
          )}

          {/* Shown only while the blank line below holds a duplicate,
              not a genuinely new row -- "Duplicate" pre-fills it but
              never inserts anything on its own, so this is the one
              place that state is visible before "Add" is clicked. */}
          {duplicatedFrom && (
            <tr aria-hidden="false">
              <td colSpan={columns.length + 1} className="pb-1 pt-3">
                <p className="text-caption text-ink-muted">
                  Duplicating a row below -- not yet saved. Change something, then click Add.{" "}
                  <button type="button" onClick={cancelDuplicate} className="underline hover:text-ink">
                    Cancel
                  </button>
                </p>
              </td>
            </tr>
          )}

          {/* The add-a-row line is deliberately outside the virtualized
              window, so it is always rendered at the end of the list. */}
          <tr className="border-t-2 border-rule">
            {columns.map((c) => (
              <td key={c.column} className="py-2 pr-3">
                {c.type === "reverse_lookup" || c.type === "presence_indicator" ? (
                  <span className="text-caption text-ink-muted/50">—</span>
                ) : (
                  <AdminCellInput
                    column={c}
                    value={newRow[c.column]}
                    options={optionsFor(c, null)}
                    onChange={(v) => setNewRowValue(c, v)}
                  />
                )}
              </td>
            ))}
            <td className="py-2">
              <button
                type="button"
                disabled={pending}
                onClick={addRow}
                className="w-fit rounded bg-accent px-3 py-1.5 text-caption font-medium text-paper transition-colors hover:bg-accent-deep disabled:opacity-50"
              >
                Add
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      </DualScrollbar>
      {rows.length > 0 && visibleRows.length === 0 && (
        <p className="mt-3 text-body text-ink-muted">No rows match the current filters.</p>
      )}

      <div className="mt-4 flex items-center gap-3">
        {/* Painted into the sticky header so it stays reachable part-way down
            a long table. Safe to portal because the save is an onClick, not a
            form submit -- a submit button loses its form association once it
            leaves the <form>. The save's own result travels with it: shown
            down here it would sit below the fold exactly when someone saved
            from a scrolled position, which is the case the header is for. */}
        <HeaderActions>
          <button
            type="button"
            disabled={!anyDirty || pending}
            onClick={saveAll}
            className="rounded bg-accent px-4 py-2 text-body font-medium text-paper transition-colors hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-40"
          >
            {pending ? "Saving..." : "Save All Changes"}
          </button>
          {error && <p role="alert" className="text-caption text-danger">{error}</p>}
          {!pending && !anyDirty && justSaved && !error && <p role="status" className="text-caption text-success">Saved.</p>}
        </HeaderActions>
        {/* Stays in place: a duplicate notice is the result of clicking Add on
            the row below, not of saving, so it belongs next to that row. */}
        {duplicateNotice && !error && <p className="text-body text-ink">{duplicateNotice}</p>}
        {isFetching && !pending && <p className="text-caption text-ink-muted">Refreshing&hellip;</p>}
      </div>
    </div>
  );
}

function AdminCellInput({
  column,
  value,
  options,
  onChange,
}: {
  column: AdminColumnConfig;
  value: unknown;
  options?: AdminOption[];
  onChange: (value: unknown) => void;
}) {
  if (column.type === "boolean" && column.booleanAsText) {
    const { trueValue, falseValue, checkboxLabel } = column.booleanAsText;
    return (
      <label className="flex items-center gap-1.5 text-caption text-ink">
        <input
          type="checkbox"
          checked={value === trueValue}
          onChange={(e) => onChange(e.target.checked ? trueValue : falseValue)}
        />
        {checkboxLabel}
      </label>
    );
  }

  if (column.type === "boolean") {
    return <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />;
  }

  if (column.type === "foreign_key" && column.foreignKey?.table === "meetings") {
    return (
      <MeetingDatePicker
        value={value}
        options={options ?? []}
        required={column.required}
        allowCreate={column.foreignKey.createIfMissing}
        onChange={onChange}
      />
    );
  }

  if (column.type === "select" && column.toggleButtons) {
    const stringValue = value == null ? "" : String(value);
    return (
      <span className="inline-flex gap-1">
        {(options ?? []).map((o) => {
          const active = o.value === stringValue;
          return (
            <button
              key={o.value}
              type="button"
              onClick={() => onChange(o.value)}
              className={[
                "rounded border px-2 py-1 text-caption",
                active ? "border-accent bg-accent text-paper" : "border-rule text-ink hover:bg-ink/5",
              ].join(" ")}
            >
              {o.label}
            </button>
          );
        })}
      </span>
    );
  }

  if (column.type === "select" || column.type === "foreign_key") {
    return (
      <select value={value == null ? "" : String(value)} onChange={(e) => onChange(e.target.value)} className={INPUT_CLASS}>
        <option value="">{column.required ? "Choose" : "None"}</option>
        {(options ?? []).map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }

  if (column.type === "select_with_other") {
    const stringValue = value == null ? "" : String(value);
    const isFixedOption = (options ?? []).some((o) => o.value === stringValue);
    // Anything that isn't blank and doesn't match a fixed option is a
    // genuine "Other" answer (including the literal word "Other" itself,
    // the fallback this app's own submit form commits when "Other" is
    // picked with nothing typed) -- the dropdown shows "Other" selected
    // for all of those, never leaving a real answer stranded off the list.
    const selectValue = stringValue === "" ? "" : isFixedOption ? stringValue : OTHER_SENTINEL;
    return (
      <div className="flex flex-col gap-1">
        <select
          value={selectValue}
          onChange={(e) => onChange(e.target.value === OTHER_SENTINEL ? OTHER_SENTINEL : e.target.value)}
          className={INPUT_CLASS}
        >
          <option value="">{column.required ? "Choose" : "None"}</option>
          {(options ?? []).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
          <option value={OTHER_SENTINEL}>Other</option>
        </select>
        {selectValue === OTHER_SENTINEL && (
          <input
            type="text"
            value={stringValue === OTHER_SENTINEL ? "" : stringValue}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Other (please specify)"
            className={INPUT_CLASS}
          />
        )}
      </div>
    );
  }

  if (column.type === "multi_select") {
    const selected = parseMultiSelectValue(value, options ?? []);
    return (
      <MultiSelectDropdown
        options={options ?? []}
        selected={selected}
        onChange={(next) => onChange(next.join(MULTI_SELECT_SEPARATOR))}
      />
    );
  }

  if (column.type === "long_text" || (column.type === "text" && column.wrap)) {
    return (
      <textarea
        value={value == null ? "" : String(value)}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        className={`${INPUT_CLASS} resize-y`}
      />
    );
  }

  const inputType = column.type === "number" ? "number" : column.type === "date" ? "date" : column.type === "time" ? "time" : "text";

  // Native date/time inputs have no reliable, discoverable way to
  // clear a value once set -- the little "x" some browsers show is
  // hover-only (invisible on touch/trackpad) and inconsistent across
  // browsers, and selecting the text and pressing Delete doesn't
  // always work either. A real "Clear" button next to the input
  // (2026-10-25, the user's own request: "I need a way to remove the
  // time or date of an announcement") fixes this for every date/time
  // column in Table Admin, not just Announcements' -- onChange("")
  // already saves correctly as `null` (`sanitizePatch`,
  // lib/admin/table-data.ts, converts an empty string to null for
  // every non-text column type). Only shown once there's actually a
  // value to clear.
  if (inputType === "date" || inputType === "time") {
    return (
      <div className="flex items-center gap-1">
        <input
          type={inputType}
          value={value == null ? "" : String(value)}
          onChange={(e) => onChange(e.target.value)}
          className={INPUT_CLASS}
        />
        {value != null && String(value) !== "" && (
          <button
            type="button"
            onClick={() => onChange("")}
            title={`Clear ${inputType}`}
            className="text-caption text-ink-muted hover:text-danger"
          >
            &times;
          </button>
        )}
      </div>
    );
  }

  if (column.type === "image") {
    const url = value == null ? "" : String(value);
    return (
      <div className="flex flex-col gap-1">
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" title="Open full image">
            <img src={url} alt="" className="h-12 w-auto max-w-[6rem] rounded border border-rule object-cover" />
          </a>
        )}
        <input type="text" value={url} onChange={(e) => onChange(e.target.value)} className={INPUT_CLASS} />
      </div>
    );
  }

  return (
    <input
      type={inputType}
      value={value == null ? "" : String(value)}
      onChange={(e) => onChange(column.type === "number" ? Number(e.target.value) : e.target.value)}
      className={INPUT_CLASS}
    />
  );
}
