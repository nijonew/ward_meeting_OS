"use client";

import { useEffect, useMemo, useReducer, useRef, useState, useTransition } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type SortingState,
} from "@tanstack/react-table";
import { useWindowVirtualizer } from "@tanstack/react-virtual";

import { saveCallingPlanningGrid, deleteCallingPlanningEntry, createCallingPlanningEntry } from "@/app/calling-planning/actions";
import { fetchCallingPlanningRows, fetchOpenCallingPlanningCallingIds } from "@/app/calling-planning/query-actions";
import { ColumnFilterDropdown } from "@/components/ColumnFilterDropdown";
import { ColumnResizeHandle } from "@/components/ColumnResizeHandle";
import { DualScrollbar } from "@/components/DualScrollbar";
import { SearchableSelect } from "@/components/SearchableSelect";
import { MultiPersonSelect } from "@/components/calling-planning/MultiPersonSelect";
import { formatCallingOptionLabel, type CallingOption } from "@/lib/data/calling-planning-shared";
import type { CallingPlanningRow } from "@/lib/data/calling-planning";
import type { PersonOption } from "@/lib/data/people";
import type { SelectOption } from "@/lib/data/select-options";
import { usePersistedSortFilter } from "@/lib/hooks/use-persisted-sort-filter";
import { useResizableColumns } from "@/lib/hooks/use-resizable-columns";

/**
 * Calling Planning's grid, rebuilt 2026-12-02 on TanStack Query +
 * Table + Virtual. Replaces CallingPlanningGridForm, which this is
 * otherwise a faithful port of -- same seven columns in the same
 * order, the same persisted sort/filter/column widths (same
 * localStorage keys, so nobody loses their own dragged widths across
 * this rebuild), the same Excel-style per-column filter checklists,
 * the same visible-position zebra striping, the same Save All Changes
 * dirty-tracking and partial-success message handling.
 *
 * **Three real problems this fixes, all found by reading the code
 * rather than guessed at.**
 *
 * 1. *Every save re-rendered the whole page.* `saveCallingPlanningGrid`
 *    ended with `revalidatePath("/calling-planning")`, so a save --
 *    even a one-character Notes edit -- re-ran this page's server
 *    render from scratch: `getSessionUser`'s 3 sequential Supabase
 *    round trips, six more parallel fetches, and (via
 *    `getUpcomingMeetings`) the entire meeting generate/cancel/
 *    auto-archive sweep, then re-rendered all 123+ rows. That
 *    revalidate is gone; a successful save now merges straight into
 *    the Query cache instead. This is on top of the 2026-11-21 fix
 *    that stopped the save *writing* unchanged rows -- that fixed the
 *    write half, this fixes the re-render half.
 *
 * 2. *Every visit paid full price.* There was no client-side cache
 *    anywhere in this app, so navigating away and back re-ran all of
 *    the above again. The server render still provides `initialData`
 *    (so first paint is no slower than before), but a return visit
 *    now renders from cache immediately and revalidates in the
 *    background.
 *
 * 3. *All 123+ rows were always mounted.* Each row mounts a
 *    `SearchableSelect` (a 327-line stateful combobox with a portal)
 *    and a `MultiPersonSelect`, and filtered-out rows were kept
 *    mounted on purpose (`hidden`, not removed) so an in-progress edit
 *    in a row a filter had just hidden wasn't silently dropped from
 *    the next save. Virtualizing means ~15 rows mounted instead of
 *    123+.
 *
 * **Controlled drafts are what makes virtualization safe, and they
 * retire two long-standing workarounds.** Every field here now reads
 * from `drafts` (React state) rather than being an uncontrolled
 * `defaultValue` input, so a row scrolling out of view -- or being
 * filtered away mid-edit -- keeps its pending edit, because the edit
 * never lived in the DOM. That removes the need for the `hidden`-row
 * trick in (3) above, and it removes the need for `key={row.<field>}`
 * on every field (the 2026-10-12 "shows saved, reverts right away"
 * fix, which existed only because React applies `defaultValue` once at
 * mount and an already-mounted uncontrolled input never re-synced to
 * the value `revalidatePath` sent back down). It also closes the
 * documented gap where Candidates was the one column whose filter
 * couldn't react to an in-progress edit, because a chip add/remove
 * fires no native change event the old form-level `onChange` could
 * catch -- it's ordinary state now, so it behaves like every other
 * column.
 *
 * **Sort compares committed values; filter compares live ones.** Both
 * are deliberate and both are pre-existing behavior: sorting on
 * in-progress edits would resort the table out from under someone
 * mid-edit, while filtering on them is exactly what the user asked for
 * ("if I have complete filtered out and then I move something to
 * complete I would like for that row to disappear"). TanStack Table
 * expresses this cleanly -- the accessor returns live text (so the
 * filter sees it), and each column's own `sortingFn` reads
 * `__committed` instead.
 *
 * **One accepted tradeoff, surfaced by eslint rather than guessed
 * at:** react-hooks/incompatible-library warns that useReactTable()
 * returns functions React Compiler cannot safely memoize, so the
 * compiler skips auto-memoizing this component. That is why every
 * derived value here (textOf, gridRows, columns, columnValues, the
 * lookup maps) sits inside an explicit useMemo -- hand-memoized on
 * purpose, not out of habit. It is a warning, not an error, and the
 * component is correct either way.
 *
 * **Candidates can "+" their own calling in as a new backfill row,
 * 2026-12-03** (the user's own request: "When someone is added as a
 * candidate to be called into a new calling I want a '+' symbol...
 * which, when clicked, adds the calling that the person already has
 * as a new calling to be filled"). `callingsByPersonId` (below) groups
 * `callingOptions` by `current_holder_id` -- every active calling a
 * given person currently holds -- and `addBackfillCalling` is just
 * `createCallingPlanningEntry` called directly with that calling's own
 * id, the exact same server action "+ Start New Calling Change" (on
 * the page itself) already uses, so the new row gets the identical
 * auto-populated release side (that calling's current holder -- this
 * same candidate -- marked "To be Released") with no special-casing
 * needed. That action still ends in its own `revalidatePath` (harmless,
 * and left alone), but this grid's own rows live in the Query cache
 * now, not the server-rendered tree, so `addBackfillCalling` also
 * invalidates this query directly -- the one real adjustment needed to
 * port this feature from the pre-rebuild `CallingPlanningGridForm`
 * onto this component. Both are handed down to every row's
 * `MultiPersonSelect`, which renders the actual "+" next to a
 * candidate's chip -- see that component's own comment for the UI
 * side of this.
 *
 * **Reaching "Approved" prompts for the same thing, same day** (the
 * user's own follow-up): with exactly one candidate selected, setting
 * Status to "Approved" checks every calling that candidate currently
 * holds and, for any that has no open (not-yet-announced)
 * `calling_planning` row anywhere -- checked via a real server call,
 * `fetchOpenCallingPlanningCallingIds`, since this page's own row
 * cache can be scoped to a single `?calling=` and blind to every other
 * calling's rows -- offers to start one, via a plain `window.confirm`
 * per missing calling. See `maybePromptBackfill` below for the rest.
 */

const COLUMNS = [
  { key: "calling", label: "Calling" },
  { key: "date_initiated", label: "Date Initiated" },
  { key: "candidates", label: "Candidates" },
  { key: "status", label: "Status" },
  { key: "notes", label: "Notes" },
  { key: "release_person", label: "Person Being Released" },
  { key: "release_status", label: "Release Status" },
] as const;
type ColumnKey = (typeof COLUMNS)[number]["key"];

const INPUT_CLASS = "w-full rounded border border-rule bg-paper px-2 py-1.5 text-xs text-ink";
const STORAGE_KEY = "calling-planning-grid-sort-filter";
const WIDTHS_STORAGE_KEY = "calling-planning-grid-column-widths";

/** Unchanged from CallingPlanningGridForm -- same starting widths and
 *  the same localStorage key, so anyone who already dragged these
 *  columns keeps their own saved widths through this rebuild. */
const DEFAULT_COLUMN_WIDTHS: Record<ColumnKey, number> = {
  calling: 260,
  date_initiated: 140,
  candidates: 220,
  status: 160,
  notes: 260,
  release_person: 220,
  release_status: 160,
};
const MIN_COLUMN_WIDTH = 72;
const MIN_COLUMN_WIDTHS: Partial<Record<ColumnKey, number>> = { calling: 170, candidates: 170 };
/** Fixed, non-resizable -- just wide enough for the Delete button. */
const DELETE_COLUMN_WIDTH = 64;

/** A row's height varies (Notes is a 3-row textarea, Candidates grows
 *  a chip per selected person), so the virtualizer measures each
 *  rendered row for real -- this is only the estimate used for rows it
 *  hasn't rendered yet, which governs scrollbar length, not layout. */
const ESTIMATED_ROW_HEIGHT = 84;

/** Nulls/blanks sort and filter as empty, always last when sorting --
 *  same convention as AdminTableEditor's sortable headers. */
function compareText(a: string, b: string): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/** The seven editable fields, in the shape the grid holds them while
 *  unsaved -- a nullable column is held as "" so an input can be
 *  controlled by it directly. */
interface RowDraft {
  calling_id: string;
  date_initiated: string;
  candidate_person_ids: string[];
  calling_status: string;
  notes: string;
  release_person_id: string;
  release_status: string;
}

/** A row with any pending draft already applied, plus the untouched
 *  original kept alongside for sorting (see this component's own doc
 *  comment on why sort and filter deliberately disagree). */
type GridRow = CallingPlanningRow & { __committed: CallingPlanningRow };

function draftOf(row: CallingPlanningRow): RowDraft {
  return {
    calling_id: row.calling_id,
    date_initiated: row.date_initiated ?? "",
    candidate_person_ids: row.candidate_person_ids,
    calling_status: row.calling_status,
    notes: row.notes ?? "",
    release_person_id: row.release_person_id ?? "",
    release_status: row.release_status,
  };
}

export function CallingPlanningTable({
  rows: initialRows,
  callingFilter,
  callingOptions,
  people,
  callingStatusOptions,
  releaseStatusOptions,
  userId,
}: {
  rows: CallingPlanningRow[];
  /** The `?calling=` filter the server already applied, part of the
   *  cache key so filtering to one calling doesn't poison the cache of
   *  the unfiltered view (or the other way round). */
  callingFilter?: string;
  callingOptions: CallingOption[];
  people: PersonOption[];
  callingStatusOptions: SelectOption[];
  releaseStatusOptions: SelectOption[];
  /** The signed-in account's own id, so this grid's remembered
   *  sort/filter/widths are scoped per person rather than shared by
   *  whoever last touched it on the same browser. */
  userId?: string | null;
}) {
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => ["calling-planning", callingFilter ?? null] as const, [callingFilter]);

  // `initialData` is the server render's own rows, so first paint costs
  // exactly what it did before this rebuild. Everything after that is a
  // cache read plus a background revalidate.
  const { data: rows = [], isFetching } = useQuery({
    queryKey,
    queryFn: () => fetchCallingPlanningRows(callingFilter),
    initialData: initialRows,
  });

  const [drafts, setDrafts] = useState<Record<string, Partial<RowDraft>>>({});
  const [deleting, startDeleteTransition] = useTransition();
  const { sort, setSort, filters, setFilters } = usePersistedSortFilter<ColumnKey>(STORAGE_KEY, userId);
  const { widths, resizeColumn, resetColumn } = useResizableColumns<ColumnKey>(
    WIDTHS_STORAGE_KEY,
    DEFAULT_COLUMN_WIDTHS,
    userId
  );

  const dirty = Object.keys(drafts).length > 0;

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people]);
  const callingNameById = useMemo(() => new Map(callingOptions.map((c) => [c.id, c.name])), [callingOptions]);
  // "(Calling) - (current holder or N/A)" for the picker's own option
  // list only -- `displayName` keeps the field's resting box showing
  // the plain title, see SearchableSelect's own doc comment.
  const callingSelectOptions = useMemo(
    () => callingOptions.map((c) => ({ id: c.id, name: formatCallingOptionLabel(c), displayName: c.name })),
    [callingOptions]
  );
  // Every active calling a given person currently holds, keyed by
  // their own id -- what drives the Candidates field's "+ add this
  // calling as a new one to be filled" button. See this component's
  // own 2026-12-03 doc comment above.
  const callingsByPersonId = useMemo(() => {
    const map = new Map<string, { id: string; name: string }[]>();
    for (const c of callingOptions) {
      if (!c.current_holder_id || !c.active) continue;
      const list = map.get(c.current_holder_id) ?? [];
      list.push({ id: c.id, name: c.name });
      map.set(c.current_holder_id, list);
    }
    return map;
  }, [callingOptions]);
  // Starts a brand-new Calling Planning row for the given calling id --
  // literally `createCallingPlanningEntry`, the same action "+ Start
  // New Calling Change" already calls, with today's date as the same
  // default that button's own form uses. The new row isn't something
  // this component already has the shape of (unlike an edited field,
  // which the save mutation merges in directly), so a success just
  // invalidates the query instead of trying to patch the cache by hand.
  const addBackfillCalling = async (callingId: string): Promise<{ error?: string } | void> => {
    const fd = new FormData();
    fd.set("calling_id", callingId);
    fd.set("date_initiated", new Date().toISOString().slice(0, 10));
    const result = await createCallingPlanningEntry(fd);
    if ("error" in result) return { error: result.error };
    void queryClient.invalidateQueries({ queryKey });
  };

  /**
   * The "approved" wrinkle on the backfill feature above, 2026-12-03
   * (the user's own follow-up): "If the calling status is moved to
   * approved and a row does not exist already (either by manual
   * creation or by the new feature '+' thing) then I want a prompt to
   * the user that offers to create the row." Called from the Status
   * select's own `onChange` -- it's edge-triggered the same way that
   * event already is (only fires when the picked value genuinely
   * changes), so flipping away from "Approved" and back prompts again,
   * which reads as "moved to Approved" literally.
   *
   * Only fires with exactly one candidate -- with zero or several,
   * there's no one specific person to check "what do they currently
   * hold" against. Checks every calling that candidate currently holds
   * (minus this row's own, same exclusion the "+" button uses), via a
   * real server round trip (`fetchOpenCallingPlanningCallingIds`) --
   * not the rows already sitting in this page's own query cache, which
   * can be scoped to a single `?calling=` and blind to every other
   * calling's rows. One plain `window.confirm` per calling still
   * missing a row, matching this app's own established pattern for
   * "offer an action, let the admin say yes or no" (every Delete
   * button already works this way) -- declining one just skips that
   * one calling, it never undoes the status change itself.
   */
  const maybePromptBackfill = async (callingId: string, candidateIds: string[]) => {
    if (candidateIds.length !== 1) return;
    const personId = candidateIds[0];
    const heldCallings = (callingsByPersonId.get(personId) ?? []).filter((c) => c.id !== callingId);
    if (heldCallings.length === 0) return;

    const openIds = new Set(await fetchOpenCallingPlanningCallingIds(heldCallings.map((c) => c.id)));
    const missing = heldCallings.filter((c) => !openIds.has(c.id));
    if (missing.length === 0) return;

    const personName = peopleById.get(personId) ?? "This candidate";
    for (const c of missing) {
      const wantsRow = window.confirm(
        `${personName} currently holds "${c.name}." There's no row yet to track backfilling it once they're released -- create one now?`
      );
      if (!wantsRow) continue;
      const result = await addBackfillCalling(c.id);
      if (result && "error" in result && result.error) {
        window.alert(`Couldn't create a row for "${c.name}": ${result.error}`);
      }
    }
  };
  const callingStatusLabels = useMemo(
    () => new Map(callingStatusOptions.map((s) => [s.value, s.label])),
    [callingStatusOptions]
  );
  const releaseStatusLabels = useMemo(
    () => new Map(releaseStatusOptions.map((s) => [s.value, s.label])),
    [releaseStatusOptions]
  );

  /** The resolved, human-readable text a column shows for a row -- what
   *  sort and filter both compare against. Identical to
   *  CallingPlanningGridForm's own `cellText`. */
  const textOf = useMemo(
    () =>
      (row: CallingPlanningRow, key: ColumnKey): string => {
        switch (key) {
          case "calling":
            return row.calling_name;
          case "date_initiated":
            return row.date_initiated ?? "";
          case "candidates":
            return row.candidate_person_ids
              .map((id) => peopleById.get(id))
              .filter((name): name is string => Boolean(name))
              .join(", ");
          case "status":
            return callingStatusLabels.get(row.calling_status) ?? row.calling_status;
          case "notes":
            return row.notes ?? "";
          case "release_person":
            return row.release_person_id ? (peopleById.get(row.release_person_id) ?? "") : "";
          case "release_status":
            return releaseStatusLabels.get(row.release_status) ?? row.release_status;
        }
      },
    [peopleById, callingStatusLabels, releaseStatusLabels]
  );

  // Rows with their pending drafts applied -- this is what the table
  // sorts, filters and renders. Rebuilt whenever a draft changes, which
  // is what makes the filter react live to an in-progress edit.
  const gridRows = useMemo<GridRow[]>(
    () =>
      rows.map((row) => {
        const d = drafts[row.id];
        if (!d) return { ...row, __committed: row };
        const callingId = d.calling_id ?? row.calling_id;
        return {
          ...row,
          calling_id: callingId,
          // Keep the displayed/filtered calling name in step with a
          // not-yet-saved calling change, so that column's own filter
          // sees the new value like every other column does.
          calling_name: callingNameById.get(callingId) ?? row.calling_name,
          date_initiated: d.date_initiated !== undefined ? d.date_initiated || null : row.date_initiated,
          candidate_person_ids: d.candidate_person_ids ?? row.candidate_person_ids,
          calling_status: d.calling_status ?? row.calling_status,
          notes: d.notes !== undefined ? d.notes || null : row.notes,
          release_person_id: d.release_person_id !== undefined ? d.release_person_id || null : row.release_person_id,
          release_status: d.release_status ?? row.release_status,
          __committed: row,
        };
      }),
    [rows, drafts, callingNameById]
  );

  const columns = useMemo<ColumnDef<GridRow>[]>(
    () =>
      COLUMNS.map((c) => ({
        id: c.key,
        // Live (draft-applied) text -- the filter compares this.
        accessorFn: (row: GridRow) => textOf(row, c.key),
        // Committed text -- sorting compares this, so editing a cell
        // never resorts the table mid-edit.
        sortingFn: (a, b) =>
          compareText(textOf(a.original.__committed, c.key), textOf(b.original.__committed, c.key)),
        // ColumnFilterDropdown's semantics: the stored Set holds the
        // EXCLUDED values (the unchecked boxes), and `null`/absent
        // means nothing excluded. Tracking exclusions rather than
        // inclusions is what makes a brand-new value -- one nobody
        // could have checked when the filter was last set -- visible by
        // default instead of silently vanishing (2026-10-12 fix).
        filterFn: (row, columnId, excluded: Set<string>) => !excluded.has(String(row.getValue(columnId))),
      })),
    [textOf]
  );

  // Memoized, and that is load-bearing rather than tidiness (2026-12-02
  // bugfix, found in a browser). Passing a freshly-built `state` object
  // to useReactTable on every render puts the component into a render
  // loop -- hundreds to thousands of renders a second, with no error and
  // no React warning. The loop starves React's passive effects, so every
  // useEffect in the component effectively stops running, which is how
  // this surfaced: sort/filter silently stopped persisting to
  // localStorage, because usePersistedSortFilter's restore and save
  // effects never ran. `data` and `columns` were already memoized (the
  // two stability requirements TanStack documents); `state` needs the
  // same treatment and is easy to miss. Note this grid rebuilt BOTH
  // slices per render, `columnFilters` included.
  //
  // Sort/filter state itself is owned by usePersistedSortFilter
  // (localStorage, per account) and driven by the handlers below
  // rather than by TanStack's own setters -- this grid's saved-state
  // format predates the rebuild and is deliberately unchanged.
  const tableState = useMemo(
    () => ({
      sorting: (sort ? [{ id: sort.key, desc: sort.direction === "desc" }] : []) as SortingState,
      columnFilters: COLUMNS.flatMap((c) => {
        const excluded = filters[c.key];
        return excluded ? [{ id: c.key, value: excluded }] : [];
      }) as ColumnFiltersState,
    }),
    [sort, filters]
  );
  const table = useReactTable({
    data: gridRows,
    columns,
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
    getFilteredRowModel: getFilteredRowModel(),
  });

  const visibleRows = table.getRowModel().rows;

  // Every distinct COMMITTED value per column, across the whole
  // unsorted/unfiltered dataset -- what each column's filter dropdown
  // offers. Deliberately committed, not live, so the checklist's own
  // options don't shuffle as someone types; and deliberately computed
  // from every row rather than from TanStack's faceted values, which
  // narrow by other columns' active filters (this grid has always
  // offered every value per column independently, matching Excel).
  const columnValues = useMemo(() => {
    const result = {} as Record<ColumnKey, string[]>;
    for (const c of COLUMNS) {
      result[c.key] = [...new Set(rows.map((r) => textOf(r, c.key)))];
    }
    return result;
  }, [rows, textOf]);

  // --- Virtualization -------------------------------------------------
  // Scrolled by the window, not an inner container: this page has never
  // had its own vertical scroll area, and adding one would change the
  // layout and fight DualScrollbar's horizontal strip. `scrollMargin`
  // tells the virtualizer how far down the document the rows start.
  const bodyAnchorRef = useRef<HTMLTableSectionElement>(null);
  // `scrollMargin` lives in a REF, not state, and that is load-bearing
  // (2026-12-02 bugfix, found in a browser against real data). It used
  // to be useState + an effect that measured once on mount. That put
  // this component into a render loop -- ~100 renders/second in a
  // production build, with no error and no React warning -- because the
  // virtualizer `useWindowVirtualizer` returns is a single MUTABLE
  // instance whose options are re-applied on every render. React is
  // free to render a component more than once with different state
  // snapshots, and when it did, the two renders set the instance's
  // `scrollMargin` to two different values in turn; each change made the
  // virtualizer notify, which re-rendered, which set it back. Measuring
  // proved the effect itself ran exactly once -- the state never
  // actually changed again, the renders simply disagreed about it.
  //
  // A ref has no snapshots, so every render -- whatever lane it belongs
  // to -- reads the same value and the instance stops being pulled two
  // ways. This is the pattern TanStack's own window-virtualized table
  // example uses (a `parentOffsetRef`), not a workaround invented here.
  // The counter exists only to schedule ONE re-render after the first
  // measurement, so the initial row window is computed from the real
  // offset rather than 0; it is guarded so it can never fire for an
  // unchanged value, which is what keeps it from becoming its own loop.
  //
  // The loop also starved React's passive effects, so every useEffect in
  // the component stopped running -- which is how this was found at all:
  // sort/filter silently stopped persisting to localStorage.
  const scrollMarginRef = useRef(0);
  const [, bumpAfterMeasure] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    const el = bodyAnchorRef.current;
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

  // --- Saving ---------------------------------------------------------
  const save = useMutation({
    // Deliberately still goes through the existing, unchanged
    // `saveCallingPlanningGrid` FormData action rather than a new JSON
    // one: that action carries a lot of hard-won behavior (per-row
    // change diffing, concurrent writes, the roster sync and its
    // partial-success reporting -- the 2026-11-21 and 2026-10-30
    // fixes), and replacing its entry point would put all of it back at
    // risk for no gain. Only *what it is sent* changed: just the fields
    // actually edited, instead of every field of every row on the page.
    mutationFn: async (pending: Record<string, Partial<RowDraft>>) => {
      const fd = new FormData();
      for (const [rowId, d] of Object.entries(pending)) {
        if (d.calling_id !== undefined) fd.set(`${rowId}::calling_id`, d.calling_id);
        if (d.date_initiated !== undefined) fd.set(`${rowId}::date_initiated`, d.date_initiated);
        if (d.calling_status !== undefined) fd.set(`${rowId}::calling_status`, d.calling_status);
        if (d.notes !== undefined) fd.set(`${rowId}::notes`, d.notes);
        if (d.release_person_id !== undefined) fd.set(`${rowId}::release_person_id`, d.release_person_id);
        if (d.release_status !== undefined) fd.set(`${rowId}::release_status`, d.release_status);
        if (d.candidate_person_ids !== undefined) {
          // The leading blank entry is what lets "remove every
          // candidate" submit as an explicit empty list rather than
          // omitting the field -- the same contract
          // MultiPersonSelect's own hidden inputs have always used, and
          // what saveCallingPlanningGrid still expects.
          fd.append(`${rowId}::candidate_person_ids`, "");
          for (const id of d.candidate_person_ids) fd.append(`${rowId}::candidate_person_ids`, id);
        }
      }
      return saveCallingPlanningGrid(null, fd);
    },
    onSuccess: (result, pending) => {
      // A hard failure keeps the drafts on screen so nothing typed is
      // lost. A partial success (`success` AND `error`, which is how a
      // blocked roster sync reports itself) really did save the rows,
      // so it clears them like any other success.
      if (!result?.success) return;
      queryClient.setQueryData<CallingPlanningRow[]>(queryKey, (old) =>
        (old ?? []).map((row) => {
          const d = pending[row.id];
          if (!d) return row;
          const callingId = d.calling_id ?? row.calling_id;
          return {
            ...row,
            calling_id: callingId,
            calling_name: callingNameById.get(callingId) ?? row.calling_name,
            date_initiated: d.date_initiated !== undefined ? d.date_initiated || null : row.date_initiated,
            candidate_person_ids: d.candidate_person_ids ?? row.candidate_person_ids,
            calling_status: d.calling_status ?? row.calling_status,
            notes: d.notes !== undefined ? d.notes || null : row.notes,
            release_person_id: d.release_person_id !== undefined ? d.release_person_id || null : row.release_person_id,
            release_status: d.release_status ?? row.release_status,
          };
        })
      );
      setDrafts({});
      // No refetch (2026-12-02, after measuring an unconditional one
      // roughly doubling save cost in Table Admin's grid). Checked
      // rather than assumed: saveCallingPlanningGrid writes exactly the
      // submitted patch to `calling_planning`, and the only other thing
      // it touches is `callings.current_holder_id` via
      // syncCallingRosterFromPlanning -- a different table this query
      // doesn't cache. So the merge above is already complete, and a
      // refetch would re-fetch data the client just supplied.
    },
  });

  const setDraft = <K extends keyof RowDraft>(rowId: string, field: K, value: RowDraft[K]) => {
    setDrafts((prev) => ({ ...prev, [rowId]: { ...prev[rowId], [field]: value } }));
  };

  const removeRow = (id: string) => {
    if (!window.confirm("Delete this calling change? This cannot be undone.")) return;
    startDeleteTransition(async () => {
      const result = await deleteCallingPlanningEntry(id);
      // ActionResult is a union ({ success } | { error }), so narrow
      // rather than reaching for .error directly.
      if (result && "error" in result && result.error) return;
      queryClient.setQueryData<CallingPlanningRow[]>(queryKey, (old) => (old ?? []).filter((r) => r.id !== id));
      setDrafts((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      void queryClient.invalidateQueries({ queryKey });
    });
  };

  const toggleSort = (key: ColumnKey) => {
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, direction: "asc" };
      if (prev.direction === "asc") return { key, direction: "desc" };
      return null;
    });
  };

  const totalTableWidth = COLUMNS.reduce((sum, c) => sum + widths[c.key], 0) + DELETE_COLUMN_WIDTH;
  const result = save.data;

  return (
    <div className="mt-4">
      <DualScrollbar>
        <table className="border-collapse text-sm" style={{ tableLayout: "fixed", width: totalTableWidth }}>
          <colgroup>
            {COLUMNS.map((c) => (
              <col key={c.key} style={{ width: widths[c.key] }} />
            ))}
            <col style={{ width: DELETE_COLUMN_WIDTH }} />
          </colgroup>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  className="relative py-2 pl-2 pr-4 text-left font-mono text-[10px] uppercase tracking-wider text-ink-muted/70"
                >
                  <div className="flex items-center">
                    <button
                      type="button"
                      onClick={() => toggleSort(c.key)}
                      className="flex items-center gap-1 hover:text-ink"
                      title="Sort by this column"
                    >
                      {c.label}
                      <span className="w-2.5 text-[9px]">
                        {sort?.key === c.key ? (sort.direction === "asc" ? "▲" : "▼") : ""}
                      </span>
                    </button>
                    <ColumnFilterDropdown
                      values={columnValues[c.key]}
                      excluded={filters[c.key] ?? null}
                      onChange={(next) => setFilters((prev) => ({ ...prev, [c.key]: next }))}
                    />
                  </div>
                  <ColumnResizeHandle
                    onResize={(deltaX) => resizeColumn(c.key, deltaX, MIN_COLUMN_WIDTHS[c.key] ?? MIN_COLUMN_WIDTH)}
                    onReset={() => resetColumn(c.key)}
                  />
                </th>
              ))}
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody ref={bodyAnchorRef}>
            {/* Spacer rows stand in for the height of the rows above and
                below the rendered window. Keeping the real <table> and
                its <colgroup> intact this way is what preserves the
                drag-to-resize column widths -- absolutely positioning
                each row instead would take them out of the table's own
                fixed layout. */}
            {paddingTop > 0 && (
              <tr aria-hidden="true">
                <td colSpan={COLUMNS.length + 1} style={{ height: paddingTop, padding: 0, border: 0 }} />
              </tr>
            )}
            {virtualRows.map((virtualRow) => {
              const tableRow = visibleRows[virtualRow.index];
              const row = tableRow.original;
              const d = drafts[row.id] ?? {};
              const committed = draftOf(row.__committed);
              const value = <K extends keyof RowDraft>(field: K): RowDraft[K] =>
                (d[field] ?? committed[field]) as RowDraft[K];
              const striped = virtualRow.index % 2 === 1;

              return (
                <tr
                  key={tableRow.id}
                  data-index={virtualRow.index}
                  ref={virtualizer.measureElement}
                  className={[
                    "border-t border-rule/60 align-top hover:bg-accent/15",
                    striped ? "bg-accent-soft" : "",
                  ].join(" ")}
                >
                  <td className="px-2 py-1.5">
                    <SearchableSelect
                      name={`${row.id}::calling_id`}
                      options={callingSelectOptions}
                      defaultValue={value("calling_id")}
                      required
                      onValueChange={(id) => setDraft(row.id, "calling_id", id)}
                      className={INPUT_CLASS}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="date"
                      value={value("date_initiated")}
                      onChange={(e) => setDraft(row.id, "date_initiated", e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <MultiPersonSelect
                      name={`${row.id}::candidate_person_ids`}
                      people={people}
                      value={value("candidate_person_ids")}
                      onDirty={() => {}}
                      onChange={(ids) => setDraft(row.id, "candidate_person_ids", ids)}
                      callingsByPersonId={callingsByPersonId}
                      excludeCallingId={row.calling_id}
                      onAddBackfillCalling={addBackfillCalling}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <select
                      value={value("calling_status")}
                      onChange={(e) => {
                        const next = e.target.value;
                        setDraft(row.id, "calling_status", next);
                        if (next === "approved") {
                          void maybePromptBackfill(row.calling_id, value("candidate_person_ids"));
                        }
                      }}
                      className={INPUT_CLASS}
                    >
                      {callingStatusOptions.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-1.5">
                    <textarea
                      value={value("notes")}
                      onChange={(e) => setDraft(row.id, "notes", e.target.value)}
                      rows={3}
                      className={INPUT_CLASS}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <select
                      value={value("release_person_id")}
                      onChange={(e) => setDraft(row.id, "release_person_id", e.target.value)}
                      className={INPUT_CLASS}
                    >
                      <option value="">None / Previously Vacant</option>
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-1.5">
                    <select
                      value={value("release_status")}
                      onChange={(e) => setDraft(row.id, "release_status", e.target.value)}
                      className={INPUT_CLASS}
                    >
                      {releaseStatusOptions.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-1.5">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => removeRow(row.id)}
                      className="text-xs text-danger/70 hover:text-danger disabled:opacity-30"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              );
            })}
            {paddingBottom > 0 && (
              <tr aria-hidden="true">
                <td colSpan={COLUMNS.length + 1} style={{ height: paddingBottom, padding: 0, border: 0 }} />
              </tr>
            )}
          </tbody>
        </table>
      </DualScrollbar>
      {visibleRows.length === 0 && <p className="mt-3 text-sm text-ink-muted">No rows match the current filters.</p>}

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          disabled={!dirty || save.isPending}
          onClick={() => save.mutate(drafts)}
          className="rounded bg-accent px-4 py-2 text-sm font-medium text-paper transition-colors hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-40"
        >
          {save.isPending ? "Saving..." : "Save All Changes"}
        </button>
        {/* A row's own edits can save successfully even when its roster
            sync couldn't (2026-10-30 bug fix, see
            saveCallingPlanningGrid's own comment) -- `error` can be set
            alongside `success` in exactly that case, so it renders as a
            plain caution note rather than danger-red, which would
            otherwise read as "nothing was saved" when the opposite is
            true. */}
        {result?.error && <p className={`text-sm ${result.success ? "text-ink" : "text-danger"}`}>{result.error}</p>}
        {!save.isPending && !dirty && result?.success && !result.error && (
          <p className="text-sm text-success">Saved.</p>
        )}
        {isFetching && !save.isPending && <p className="text-xs text-ink-muted">Refreshing&hellip;</p>}
      </div>
    </div>
  );
}
