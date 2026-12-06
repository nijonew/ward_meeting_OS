"use client";

import { useEffect, useMemo, useReducer, useRef, useState, useTransition } from "react";
import { ColumnFilterDropdown } from "@/components/ColumnFilterDropdown";
import { ColumnResizeHandle } from "@/components/ColumnResizeHandle";
import { PushToClassesButton } from "@/components/youth-activities/PushToClassesButton";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import type { ActivityView } from "@/lib/data/activity-views";
import { usePersistedSortFilter } from "@/lib/hooks/use-persisted-sort-filter";
import { useResizableColumns } from "@/lib/hooks/use-resizable-columns";
import { DualScrollbar } from "@/components/DualScrollbar";
import { classesForCombinedGroup, COMBINED_GROUP_PATHS } from "@/lib/data/class-activities-shared";
import type { YouthActivityRow } from "@/lib/data/youth-activities";

/**
 * Delete, re-added 2026-10-16 (the user's own report: "I am not
 * seeing where I have the ability to delete a youth activity whether
 * it is combined or not") -- a plain `type="button"` + `useTransition`
 * call, same reasoning as `PushToClassesButton` right above it: this
 * sits inside `editable`/`deletable` mode's own table, and a real
 * submit button would trigger the grid's own Save All Changes (when
 * `editable` is also on) instead of deleting anything. `window.confirm`
 * first, matching `DeleteMeetingButton`'s own convention for an
 * irreversible action -- unlike Cancel (a separate, unrelated flag),
 * there's no "undo" once this runs.
 *
 * **`warnShared`, 2026-10-16** -- Upcoming Activities (see
 * `realActivityId`'s own comment below) shows a Combined activity
 * once per attending class, so deleting it from there removes it for
 * every one of those classes at once, not just the one row on screen.
 * The confirm text says so explicitly when `warnShared` is set, rather
 * than letting it look like an ordinary single-row delete.
 */
function DeleteActivityButton({
  activityId,
  label,
  warnShared = false,
  remove,
}: {
  activityId: string;
  label: string;
  warnShared?: boolean;
  remove: ActivityTableActions["remove"];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const onClick = () => {
    const warning = warnShared
      ? `Permanently delete "${label}"? This is a Combined activity -- deleting it removes it for every class that attends it. This cannot be undone.`
      : `Permanently delete "${label}"? This cannot be undone.`;
    if (!window.confirm(warning)) return;
    setError(null);
    startTransition(async () => {
      const result = await remove(activityId);
      if ("error" in result) setError(result.error);
    });
  };

  return (
    <div className="flex flex-col items-start gap-0.5">
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        className="text-xs text-danger/70 hover:text-danger disabled:opacity-50"
      >
        {pending ? "Deleting..." : "Delete"}
      </button>
      {error && <span className="text-[10px] text-danger">{error}</span>}
    </div>
  );
}

const ALL_COLUMNS = [
  { key: "date", label: "Date" },
  { key: "time", label: "Time" },
  { key: "group", label: "Group" },
  { key: "description", label: "Description" },
  // Relabeled "Planning Group," 2026-11-28 (the user's own request) --
  // matches the real column name and every other place this same field
  // is already labeled (AddActivityForm.tsx, the Manage page's own Add
  // Activity form, Table Admin's registry.ts) -- this was the one
  // remaining spot still calling it "In Charge."
  { key: "planning_group", label: "Planning Group" },
  { key: "notes", label: "Notes" },
] as const;
type ColumnKey = (typeof ALL_COLUMNS)[number]["key"];
/** The two extra columns that only exist conditionally (Confirmed when
 *  `editable`, Overwrite when `showOverwriteColumn`) -- not part of
 *  `ALL_COLUMNS` since neither is sortable/filterable, but both still
 *  get a real, resizable width like every other column here. */
type ResizableKey = ColumnKey | "confirmed" | "overwrite";

const INPUT_CLASS = "w-full rounded border border-rule bg-paper px-2 py-1.5 text-xs text-ink";
const initialSaveState: { error?: string; success?: boolean } = {};

/** First-visit-only starting widths (px) -- see
 *  CallingPlanningGridForm's own 2026-11-28 comment for the full
 *  reasoning. Description/Notes are free text and start wider;
 *  Date/Time/Confirmed are fixed-shape and start narrow. */
const DEFAULT_COLUMN_WIDTHS: Record<ResizableKey, number> = {
  date: 110,
  time: 100,
  group: 150,
  description: 220,
  planning_group: 170,
  notes: 220,
  confirmed: 100,
  overwrite: 160,
};
const MIN_COLUMN_WIDTH = 72;
/** Fixed, non-resizable -- wide enough for "Duplicate" next to the
 *  sticky Delete button/error message (2026-12-03; was 110px when it
 *  held only Delete). Resizing a sticky `position: sticky` column
 *  would add real complexity (its own pinned background has to track
 *  whatever width it's dragged to) for a column nobody drags in
 *  practice -- same "Delete stays fixed" precedent as
 *  CallingPlanningGridForm's own DELETE_COLUMN_WIDTH. */
const DELETE_COLUMN_WIDTH = 140;

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatTime(t: string) {
  const [h, m] = t.split(":").map(Number);
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${period}`;
}

/**
 * `explodeActivitiesByClass` gives a Combined-sourced row a synthetic
 * id (`<sourceId>::<className>`) so up to 6 exploded rows can share one
 * real `youth_activities` row safely in a read-only view -- see that
 * function's own comment. Delete is a real, id-keyed action (unlike
 * plain display), so it must always target the real row, never the
 * synthetic one -- this strips the `::<className>` suffix back off
 * when present, and is a no-op for an ordinary, non-exploded row (the
 * three Combined-group pages' own rows, which are never synthetic).
 */
function realActivityId(id: string): string {
  const sep = id.indexOf("::");
  return sep === -1 ? id : id.slice(0, sep);
}

/**
 * Where "Edit activity" should point for ANY row, not just a
 * Combined-sourced one, 2026-11-04 (the user's own request: "I want an
 * 'Edit Activity' button for every activity, not just the combined
 * activities"). Three cases:
 * - An exploded row (`source_group_name` set -- only happens on
 *   Upcoming Activities) -> the real Combined page it was drawn from,
 *   whether this row's own displayed content actually came from that
 *   Combined row or from this class's own individual row that's still
 *   covered by one on the same date (2026-11-08, see
 *   `explodeActivitiesByClass`'s own comment on this exact case --
 *   routing to the per-class grid there led to a real, reported edit
 *   that silently never touched the Combined activity the user
 *   actually meant to change).
 * - A raw row whose own `group_name` IS one of the three Combined
 *   pseudo-groups (only happens on a Combined-group page itself,
 *   rendered read-only, e.g. the public `?readonly=1` link) -> that
 *   same page -- a harmless self-link, not reachable any other way
 *   from here.
 * - Anything else -- an ordinary individual class with no Combined row
 *   covering it on this date at all, which (given the two cases above)
 *   can only ever appear on Upcoming Activities -- the per-class
 *   Manage grid for that one class.
 */
function editHrefFor(row: YouthActivityRow): string {
  const combinedSource = row.source_group_name ?? (classesForCombinedGroup(row.group_name) ? row.group_name : null);
  if (combinedSource) return COMBINED_GROUP_PATHS[combinedSource] ?? "/youth-activities";
  return `/youth-activities/manage/classes?class=${encodeURIComponent(row.group_name)}`;
}

/** Same convention as CallingPlanningGridForm's sortable headers --
 *  nulls/blanks always sort last regardless of direction. */
function compareText(a: string, b: string): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/**
 * The read-only "favorite grid format" table for youth activities
 * (2026-10-10, the user's own request for Upcoming Activities and the
 * three Combined-group views: "table/matrix format similar to other
 * table pages... filterable for specific classes/quorums"). Reuses the
 * exact same click-to-sort interaction CallingPlanningGridForm already
 * established. Filtering is ColumnFilterDropdown -- an Excel/Sheets-
 * style checklist of a column's own distinct values -- rather than a
 * free-text box (2026-10-10, the user's own follow-up: "I want it
 * everywhere we have a filter"), which handles "filterable by specific
 * classes/quorums" directly: the Group column's dropdown just lists
 * every class/quorum/Combined-group actually present. No save/edit
 * affordances at all -- these pages are deliberately read-only, all
 * adding/editing/generating stays on the Youth Activities Management
 * page.
 *
 * `showGroupColumn` is false on the three Combined-group pages, which
 * already pre-filter to one group server-side -- showing a column
 * where every row has the same value would be redundant there.
 *
 * **Row contrast, 2026-10-10** (the user's own report: "rows blend
 * together quite a bit") -- zebra striping (skipped in favor of the
 * existing `bg-danger/5` tint on a cancelled row, so the two never
 * compete) plus `hover:bg-accent/15`, applied identically across every
 * "favorite grid format" page in this app -- see CallingPlanningGridForm's
 * own comment for the full reasoning (including why gray striping was
 * revised to this warm accent tint).
 *
 * **Striping keyed off visible position, not DOM position, 2026-10-11**
 * -- originally plain CSS `even:bg-accent-soft`, which (like
 * CallingPlanningGridForm, see that file's own comment for the full
 * writeup) counted hidden filtered-out rows toward its `:nth-child`
 * parity, so two consecutive visible rows could land on the same shade
 * after filtering. `stripeByRowId` below fixes that the same way.
 *
 * **Sort/filter persisted across page refreshes, 2026-10-10** (the
 * user's own request: "is there a way to remember the sorts and
 * filters so they don't reset every time the page is refreshed") --
 * via `usePersistedSortFilter` (`lib/hooks/use-persisted-sort-filter.ts`).
 * `storageKey` is required, not defaulted, specifically because this
 * one component renders on four different pages (Upcoming Activities,
 * Combined YM & YW, Combined YM, Combined YW) that each need their own
 * independent remembered state -- see that hook's own comment.
 *
 * **`showOverwriteColumn`, 2026-10-11** (the user's own request: "a
 * button to command that the combined activity overwrite the activity
 * on the same date of the appropriate groups") -- an extra column, on
 * only the three Combined-group pages, with a per-row
 * PushToClassesButton. Still false on Upcoming Activities (a mix of
 * every group, most rows not Combined at all) and computed per-row
 * via `classesForCombinedGroup`, not a blanket page-level flag, so a
 * non-Combined row occasionally mixed into one of those three pages
 * (shouldn't happen today, but nothing guarantees it never will)
 * simply renders no button rather than erroring.
 *
 * **No longer read-only everywhere, 2026-10-11** (the user's own
 * follow-up request: "I want to be able to modify combined activities.
 * I also want to see which group is in charge of the activity") --
 * this component's own doc comment above still describes the original
 * design, which this extends rather than replaces:
 * - **`showPlanningGroupColumn`**: a new "In Charge" column showing
 *   `planning_group` (which class is on the hook to plan a combined
 *   week -- see youth_activity_rotations' own architecture entry) --
 *   `false` by default (Upcoming Activities leaves it off, since most
 *   of its rows are individual-class activities with no
 *   `planning_group` at all), passed `true` on the three Combined-group
 *   pages.
 * - **`editable`**: Time/Description/In Charge/Notes become real
 *   inputs, same "favorite grid format" dirty-tracking/Save-All-Changes
 *   pattern as every other editable grid in this app
 *   (`useActionState` + `saveActivityGrid`,
 *   `app/youth-activities/actions.ts`) -- `false` by default (Upcoming
 *   Activities stays purely read-only, matching the original design),
 *   passed `true` on the three Combined-group pages gated the same way
 *   their existing Add Activity/Overwrite controls already are
 *   (`youth_activity_planning`). Date and Group stay read-only even
 *   when editable -- Date is the row's own key, and Group is fixed to
 *   whichever page it's rendered on; changing either would move the
 *   row off this page entirely, a bigger operation than "modify this
 *   activity" asked for.
 *
 * **Delete column, 2026-10-16** (the user's own report: "I am not
 * seeing where I have the ability to delete a youth activity whether
 * it is combined or not") -- originally tied to the same `editable`
 * flag as the save grid, so it showed exactly where Add/Edit/Overwrite
 * already did (the three Combined-group pages), never on read-only
 * Upcoming Activities.
 *
 * **Decoupled into its own `deletable` prop, 2026-10-16** (the hub
 * cleanup: "All tiles should allow authorized users to add, delete
 * activities in the upcoming activities, combined YM/YW, combined YW,
 * Combined YM tiles") -- Upcoming Activities now needed Delete too,
 * but NOT full inline `editable`: every row there can be one of up to
 * 6 *exploded* copies of the same real Combined activity, all sharing
 * one real id (see `explodeActivitiesByClass`), so turning on
 * `editable` there would render the same `"<id>::title"` input name up
 * to 6 times at once -- a real correctness bug (`saveActivityGrid`
 * would only ever see whichever one happened to submit last). Delete
 * has no such problem (`realActivityId` always resolves back to the
 * one real row regardless of how many exploded copies are on screen),
 * so it's independently gated: `deletable` renders just the Delete
 * column and button, with no inline-edit inputs and no wrapping
 * Save-All-Changes `<form>` unless `editable` is also on. The three
 * Combined-group pages pass both (unchanged); Upcoming Activities
 * passes `deletable` alone.
 *
 * **Delete pinned to the right edge, 2026-10-17** (the user's own
 * report, after confirming Delete was already there all along: "It
 * may have been there before and I didn't see it because it was
 * hidden by the scroll" -- then asked to pin it). `sticky right-0` on
 * both the header and each body cell keeps it visible at the right
 * edge of the table's own `overflow-x-auto` container regardless of
 * horizontal scroll position. A sticky cell needs its own opaque
 * background (the row's `<tr>` background doesn't automatically show
 * through a positioned cell the way it would an ordinary one) --
 * `rowBgClass` is computed once per row and reused for both the `<tr>`
 * and the pinned cell, so the pinned Delete button's background always
 * matches its own row (striped, cancelled-tinted, or plain) instead of
 * clashing with whatever scrolls underneath it.
 *
 * **Confirmed column, 2026-10-17** (the user's own report, same
 * message: "I have inconsistency about what is marked as tentative and
 * what isn't... I can't see where we make something tentative vs
 * confirmed"). Not a scroll problem this time -- there genuinely was no
 * control here at all. The Title cell's own "Tentative" badge (next to
 * "Cancelled") has always been read-only on every page this component
 * renders; the only existing way to flip it was `ClassActivityGridForm`'s
 * own Confirmed checkbox (a different grid, scoped to one class at a
 * time) or Table Admin's raw grid. Added the identical checkbox here,
 * same hidden-"false"-before-the-real-checkbox convention as that
 * component (and Stake Business before it) -- gated on `editable`
 * alone, not `deletable`, for the same duplicate-field-name reason
 * Time/Title/Notes already are: Upcoming Activities can show the same
 * real row exploded into up to 6 copies, and a same-named checkbox
 * repeated that many times has no well-defined submitted value.
 *
 * **"Tentative" badge removed entirely, 2026-11-15** (the user's own
 * request: "I want to eliminate the tentative label from all youth
 * activities"). The Title cell no longer shows it next to "Cancelled"
 * on any page this component renders -- `row.confirmed` is otherwise
 * untouched (still a real column, still toggled via the Confirmed
 * checkbox above), so nothing about whether an activity counts as
 * confirmed changed, only whether that state is ever called out in
 * text. The Confirmed column/checkbox itself is unaffected -- its own
 * header already says what it means with no need for a second label
 * elsewhere on the row.
 *
 * **Columns gained real, drag-to-resize widths, 2026-12-02** (the
 * user's own request, applying Calling Planning's own mechanism to
 * every other "favorite grid format" page: "Lets do 1-4"). Same
 * `table-layout: fixed` + `<colgroup>` + `useResizableColumns`/
 * `ColumnResizeHandle` wiring -- see CallingPlanningGridForm's own
 * 2026-11-28 comment for the full reasoning. Widths are stored per
 * `storageKey` (already required, and already unique per one of the
 * four pages this renders on) with a `::column-widths` suffix so it
 * never collides with that same key's own sort/filter entry. The
 * sticky Delete column stays a fixed width, not resizable -- see
 * DELETE_COLUMN_WIDTH's own comment.
 *
 * **"Duplicate," 2026-12-03** (the user's own request, extending what
 * was already built for Calling Planning and Table Admin: "Let's also
 * do youth activities"). `editable`-only, like Delete is `deletable`-
 * only -- there is no inline-edit UI anywhere on the read-only
 * (Upcoming Activities) pages for a duplicate to actually be changed
 * on before saving, so the button simply isn't offered there.
 *
 * A genuinely different mechanism from both of those, since this grid
 * has no existing "blank new row" slot to reuse (unlike
 * `AdminTableEditor`) and no fixed small column set to build a
 * one-size insert action against the way Calling Planning's did --
 * what it does have is `addYouthActivity`, the exact same server
 * action the separate `AddActivityForm` already calls. "Duplicate" on
 * any row (real or itself an unsaved duplicate) copies its CURRENT
 * (draft-applied) values into a new `pendingNewRows` entry -- a real
 * `YouthActivityRow` shape with a temporary `new-<uuid>` id, merged
 * into `allRows` so it flows through the exact same sort/filter/
 * virtualization pipeline every real row already does. `cancelled`/
 * `cancellation_note` are reset on the copy (a fresh duplicate
 * shouldn't inherit "already cancelled"); every field this grid
 * doesn't itself edit (Date, Group, Location, Category, Leads) copies
 * straight through unchanged, since there's no UI here to change any
 * of them anyway.
 *
 * It only becomes a real row on "Save All Changes," and only if its
 * current values differ from the snapshot it was duplicated from in
 * at least one of the five fields this grid actually edits -- an
 * untouched duplicate is left pending, unsaved, every time Save is
 * clicked, which is what "can't be saved unless a change is made"
 * means here (the same constraint Calling Planning's own version
 * enforces, by the same comparison shape). `save`'s own mutation
 * splits real-row edits (still `saveActivityGrid`, unchanged) from
 * duplicate-row inserts (`addYouthActivity`, one call per duplicate
 * that actually changed) and `describeSaveOutcome` folds both halves
 * into one status line.
 */
/** The five editable fields, held as strings while unsaved so an input
 *  can be controlled by them directly. `confirmed` is "true"/"false"
 *  because that is exactly what saveActivityGrid reads off the wire. */
interface ActivityDraft {
  activity_time: string;
  title: string;
  planning_group: string;
  notes: string;
  confirmed: string;
}

function committedDraft(row: YouthActivityRow): ActivityDraft {
  return {
    activity_time: row.activity_time ?? "",
    title: row.title,
    planning_group: row.planning_group ?? "",
    notes: row.notes ?? "",
    confirmed: row.confirmed ? "true" : "false",
  };
}

/** Whether two drafts are identical across every editable field --
 *  what tells "Duplicate" (below) apart from a genuinely new save. */
function draftsEqual(a: ActivityDraft, b: ActivityDraft): boolean {
  return (
    a.activity_time === b.activity_time &&
    a.title === b.title &&
    a.planning_group === b.planning_group &&
    a.notes === b.notes &&
    a.confirmed === b.confirmed
  );
}

/** What one "Save All Changes" click did, once it could also create
 *  duplicate activities alongside updating existing ones. */
interface SaveOutcome {
  existing: { error?: string; success?: boolean } | null;
  insertedTempIds: string[];
  insertErrors: string[];
  skippedUnchangedCount: number;
}

/** One combined status line -- see CallingPlanningTable's own
 *  identically-shaped `describeSaveOutcome` for the full reasoning;
 *  this grid's own existing-row result never carries a success+warning
 *  combination the way that one's roster sync can, so there is one
 *  fewer case to fold in here. */
function describeSaveOutcome(outcome: SaveOutcome | undefined, dirty: boolean): { tone: "success" | "caution" | "danger"; text: string } | null {
  if (!outcome) return null;
  if (outcome.existing && !outcome.existing.success) {
    return { tone: "danger", text: outcome.existing.error ?? "Couldn't save." };
  }

  const parts: string[] = [];
  let tone: "success" | "caution" | "danger" = "success";

  if (outcome.insertedTempIds.length > 0) {
    parts.push(`${outcome.insertedTempIds.length} duplicate activit${outcome.insertedTempIds.length === 1 ? "y" : "ies"} created.`);
  }
  if (outcome.insertErrors.length > 0) {
    parts.push(`${outcome.insertErrors.length} duplicate(s) couldn't be created: ${outcome.insertErrors.join("; ")}`);
    tone = "danger";
  }
  if (outcome.skippedUnchangedCount > 0) {
    const n = outcome.skippedUnchangedCount;
    parts.push(`${n} duplicate${n === 1 ? "" : "s"} not saved -- change something to create ${n === 1 ? "it" : "them"}.`);
    if (tone === "success") tone = "caution";
  }

  if (parts.length === 0) return dirty ? null : { tone: "success", text: "Saved." };
  return { tone, text: parts.join(" ") };
}

/** Only sizes rows the virtualizer hasn't rendered yet (so it governs
 *  scrollbar length, not layout) -- real heights are measured. */
const ESTIMATED_ROW_HEIGHT = 72;

export interface ActivityTableActions {
  fetch: (view: ActivityView) => Promise<YouthActivityRow[]>;
  add: (form: FormData) => Promise<{ success: true } | { error: string }>;
  save: (form: FormData) => Promise<{ success?: boolean; error?: string }>;
  remove: (id: string) => Promise<{ success: true } | { error: string }>;
  push: (id: string) => Promise<{ success: true } | { error: string }>;
}

export function ActivitiesTable({
  activities: initialActivities,
  actions,
  cacheScope,
  showEditLinks = true,
  view,
  showGroupColumn = true,
  showPlanningGroupColumn = false,
  showOverwriteColumn = false,
  editable = false,
  deletable = false,
  storageKey,
  userId,
}: {
  activities: YouthActivityRow[];
  actions: ActivityTableActions;
  cacheScope?: string;
  showEditLinks?: boolean;
  /** Which of the four read-only views this instance is showing -- the
   *  TanStack Query cache key, and what the refetch action resolves
   *  rows for. See lib/data/activity-views.ts. */
  view: ActivityView;
  showGroupColumn?: boolean;
  showPlanningGroupColumn?: boolean;
  showOverwriteColumn?: boolean;
  editable?: boolean;
  deletable?: boolean;
  storageKey: string;
  /** The signed-in account's own id, so this table's remembered
   *  sort/filter is scoped per person rather than shared by whoever
   *  last touched it on the same browser -- see usePersistedSortFilter. */
  userId?: string | null;
}) {
  const { sort, setSort, filters, setFilters } = usePersistedSortFilter<ColumnKey>(storageKey, userId);
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => ["youth-activities", view, cacheScope] as const, [view, cacheScope]);

  // The server render's own rows seed the cache, so first paint costs
  // what it did before. Flipping between Upcoming and the three
  // Combined views is then a cache hit rather than a fresh server
  // render of the page (which also re-runs the generate/cancel/
  // placeholder sweeps -- see fetchActivitiesForView on why the client
  // refetch deliberately skips those).
  const { data: activities = [], isFetching } = useQuery({
    queryKey,
    queryFn: () => actions.fetch(view),
    initialData: initialActivities,
    refetchOnMount: !cacheScope,
  });

  // Pending, unsaved edits, keyed by row id. Controlled state rather
  // than uncontrolled defaultValue inputs, which is what makes
  // virtualization safe: a row scrolling out of view (or filtered away
  // mid-edit) unmounts, and an edit that lived only in the DOM would go
  // with it.
  const [drafts, setDrafts] = useState<Record<string, Partial<ActivityDraft>>>({});
  // Unsaved duplicates -- real `YouthActivityRow` shapes with a
  // temporary `new-<uuid>` id. See this component's own 2026-12-03
  // doc comment above.
  const [pendingNewRows, setPendingNewRows] = useState<YouthActivityRow[]>([]);
  const dirty = Object.keys(drafts).length > 0;

  // Real rows plus whatever's been duplicated but not yet saved --
  // every row-shaped thing this grid sorts, filters, renders and (once
  // actually edited) can save, in one list.
  const allRows = useMemo(() => [...activities, ...pendingNewRows], [activities, pendingNewRows]);
  const pendingIds = useMemo(() => new Set(pendingNewRows.map((r) => r.id)), [pendingNewRows]);

  const columns = ALL_COLUMNS.filter(
    (c) => (c.key !== "group" || showGroupColumn) && (c.key !== "planning_group" || showPlanningGroupColumn)
  );
  // The full resizable set, in header order -- base columns plus
  // whichever conditional ones this instance actually shows. Stable
  // for the life of this mounted instance (editable/showOverwriteColumn
  // are fixed props per page, see useResizableColumns's own doc
  // comment on why that's all this needs).
  const resizableColumns: { key: ResizableKey }[] = [
    ...columns,
    ...(editable ? [{ key: "confirmed" as const }] : []),
    ...(showOverwriteColumn ? [{ key: "overwrite" as const }] : []),
  ];
  const defaultWidths = useMemo(() => {
    const result = {} as Record<ResizableKey, number>;
    for (const c of resizableColumns) result[c.key] = DEFAULT_COLUMN_WIDTHS[c.key];
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- resizableColumns is stable for the life of this mounted instance (see doc comment above)
  }, [storageKey]);
  const { widths, resizeColumn, resetColumn } = useResizableColumns<ResizableKey>(
    `${storageKey}::column-widths`,
    defaultWidths,
    userId
  );
  const showDeleteColumn = editable || deletable;
  const totalTableWidth =
    resizableColumns.reduce((sum, c) => sum + (widths[c.key] ?? DEFAULT_COLUMN_WIDTHS[c.key]), 0) +
    (showDeleteColumn ? DELETE_COLUMN_WIDTH : 0);

  /** A row's value for an editable field: its pending draft if there is
   *  one, otherwise what's saved. */
  const valueOf = <K extends keyof ActivityDraft>(row: YouthActivityRow, field: K): ActivityDraft[K] => {
    const d = drafts[row.id];
    if (d && d[field] !== undefined) return d[field] as ActivityDraft[K];
    return committedDraft(row)[field];
  };

  const setDraft = <K extends keyof ActivityDraft>(rowId: string, field: K, value: ActivityDraft[K]) => {
    setDrafts((prev) => ({ ...prev, [rowId]: { ...prev[rowId], [field]: value } }));
  };

  /**
   * "Duplicate" on any row (real or itself an unsaved duplicate) --
   * copies its CURRENT (draft-applied) values for the five fields this
   * grid edits, and everything else straight off the source row
   * verbatim (Date, Group, Location, Category, Leads -- none editable
   * here, so there is no draft to apply to any of them). `cancelled`/
   * `cancellation_note` are reset -- a fresh duplicate shouldn't start
   * out already cancelled.
   */
  const duplicateRow = (sourceRow: YouthActivityRow) => {
    const snapshot: YouthActivityRow = {
      ...sourceRow,
      id: `new-${crypto.randomUUID()}`,
      activity_time: valueOf(sourceRow, "activity_time") || null,
      title: valueOf(sourceRow, "title"),
      planning_group: valueOf(sourceRow, "planning_group") || null,
      notes: valueOf(sourceRow, "notes") || null,
      confirmed: valueOf(sourceRow, "confirmed") === "true",
      cancelled: false,
      cancellation_note: null,
      source_group_name: undefined,
    };
    setPendingNewRows((prev) => [...prev, snapshot]);
  };

  /** A pending duplicate has never been saved anywhere -- discarding
   *  it is just local state, no server call and no "cannot be undone"
   *  confirm needed, unlike a real row's own Delete. */
  const removePendingRow = (id: string) => {
    if (!window.confirm("Discard this duplicate? Nothing has been saved yet.")) return;
    setPendingNewRows((prev) => prev.filter((r) => r.id !== id));
    setDrafts((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  /** Committed (last-saved) display text -- what sorting compares, so a
   *  cell edit never resorts the table mid-edit. */
  const cellText = (row: YouthActivityRow, key: ColumnKey): string => {
    switch (key) {
      case "date":
        return row.activity_date;
      case "time":
        return row.activity_time ?? "";
      case "group":
        return row.group_name;
      case "description":
        return row.title;
      case "planning_group":
        return row.planning_group ?? "";
      case "notes":
        return row.notes ?? "";
    }
  };

  /** Draft-aware display text -- what the filter compares, so an edit
   *  to a value the active filter excludes hides the row right away. */
  const liveCellText = (row: YouthActivityRow, key: ColumnKey): string => {
    switch (key) {
      case "time":
        return valueOf(row, "activity_time");
      case "description":
        return valueOf(row, "title");
      case "planning_group":
        return valueOf(row, "planning_group");
      case "notes":
        return valueOf(row, "notes");
      // Date and Group are never editable in this grid, so there is no
      // draft for them to differ from.
      default:
        return cellText(row, key);
    }
  };

  const toggleSort = (key: ColumnKey) => {
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, direction: "asc" };
      if (prev.direction === "asc") return { key, direction: "desc" };
      return null;
    });
  };

  const tanstackColumns = useMemo<ColumnDef<YouthActivityRow>[]>(
    () =>
      ALL_COLUMNS.map((c) => ({
        id: c.key,
        accessorFn: (row: YouthActivityRow) => cellText(row, c.key),
        // This app's own comparator, not TanStack's auto-detected one:
        // compareText sorts blanks last in both directions and uses
        // numeric/base-sensitivity collation. Leaving it to TanStack
        // would quietly change how empty Time/Notes cells order.
        sortingFn: (a, b) => compareText(cellText(a.original, c.key), cellText(b.original, c.key)),
      })),
    []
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
  // Sort state stays owned by usePersistedSortFilter (localStorage, per
  // account) and driven by toggleSort -- this grid's saved format is
  // deliberately unchanged.
  const tableState = useMemo(
    () => ({ sorting: (sort ? [{ id: sort.key, desc: sort.direction === "desc" }] : []) as SortingState }),
    [sort]
  );
  const tableInstance = useReactTable({
    data: allRows,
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

  const columnValues = useMemo(() => {
    const result = {} as Record<ColumnKey, string[]>;
    for (const c of columns) {
      result[c.key] = [...new Set(allRows.map((r) => cellText(r, c.key)))];
    }
    return result;
  }, [allRows, columns]);

  // Filtering runs over TanStack's sorted row model and compares
  // DRAFT-AWARE text, so editing a cell to a value the active filter
  // excludes hides that row right away -- matching what the other
  // rebuilt grids already do, and what the user asked for on Calling
  // Planning ("if I have complete filtered out and then I move
  // something to complete I would like for that row to disappear").
  // Sorting still compares committed values, above.
  //
  // Rows are no longer kept mounted-but-hidden to protect an edit in a
  // row a filter just hid: drafts live in React state now, not the DOM.
  // Not memoized, matching AdminTableEditor and CallingPlanningTable --
  // see AdminTableEditor's own comment on the stale-memo bug this shape
  // avoids. (This one's dependency list was actually correct; it is
  // unmemoized anyway so all three grids share one shape.)
  const visibleRows = tableInstance.getRowModel().rows.filter((r) =>
    columns.every((c) => {
      const excluded = filters[c.key];
      return excluded == null || !excluded.has(liveCellText(r.original, c.key));
    })
  );

  // saveActivityGrid needs the COMPLETE five-field set for every REAL
  // row it is given -- it defaults anything missing to "" and then
  // rejects a blank title -- so a dirty row sends all five of its
  // current values, not just the fields that changed. (Different
  // contract from saveCallingPlanningGrid, which patches only what it
  // is sent.) A pending duplicate never reaches that action at all --
  // it goes to `addYouthActivity` instead, one INSERT per duplicate
  // that's actually changed since it was made. See this component's
  // own 2026-12-03 doc comment above.
  const save = useMutation({
    mutationFn: async (pending: Record<string, Partial<ActivityDraft>>): Promise<SaveOutcome> => {
      const existingPending: Record<string, Partial<ActivityDraft>> = {};
      const newRowDrafts: { tempId: string; row: YouthActivityRow; merged: ActivityDraft }[] = [];
      let skippedUnchangedCount = 0;

      for (const [id, patch] of Object.entries(pending)) {
        const source = pendingNewRows.find((r) => r.id === id);
        if (!source) {
          existingPending[id] = patch;
          continue;
        }
        const base = committedDraft(source);
        const merged = { ...base, ...patch };
        if (draftsEqual(merged, base)) skippedUnchangedCount++;
        else newRowDrafts.push({ tempId: id, row: source, merged });
      }

      let existing: { error?: string; success?: boolean } | null = null;
      if (Object.keys(existingPending).length > 0) {
        const fd = new FormData();
        for (const rowId of Object.keys(existingPending)) {
          const row = activities.find((a) => a.id === rowId);
          if (!row) continue;
          const merged = { ...committedDraft(row), ...existingPending[rowId] };
          fd.set(`${rowId}::activity_time`, merged.activity_time);
          fd.set(`${rowId}::title`, merged.title);
          fd.set(`${rowId}::planning_group`, merged.planning_group);
          fd.set(`${rowId}::notes`, merged.notes);
          fd.set(`${rowId}::confirmed`, merged.confirmed);
        }
        existing = await actions.save(fd);
      }

      const insertedTempIds: string[] = [];
      const insertErrors: string[] = [];
      for (const { tempId, row, merged } of newRowDrafts) {
        const fd = new FormData();
        fd.set("activity_date", row.activity_date);
        fd.set("activity_time", merged.activity_time);
        fd.set("title", merged.title);
        fd.set("group_name", row.group_name);
        fd.set("location", row.location ?? "");
        fd.set("development_category", row.development_category ?? "");
        fd.set("planning_group", merged.planning_group);
        fd.set("youth_lead", row.youth_lead ?? "");
        fd.set("advisor_lead", row.advisor_lead ?? "");
        fd.set("notes", merged.notes);
        const result = await actions.add(fd);
        if ("error" in result) insertErrors.push(result.error);
        else insertedTempIds.push(tempId);
      }

      return { existing, insertedTempIds, insertErrors, skippedUnchangedCount };
    },
    onSuccess: (outcome, pending) => {
      // A hard failure on the existing-row half keeps every existing
      // row's draft on screen so nothing typed is lost -- same rule as
      // before this feature, just scoped to that half now that a save
      // can also independently create duplicate rows.
      if (outcome.existing?.success) {
        queryClient.setQueryData<YouthActivityRow[]>(queryKey, (old) =>
          (old ?? []).map((row) => {
            const d = pending[row.id];
            if (!d) return row;
            const merged = { ...committedDraft(row), ...d };
            return {
              ...row,
              activity_time: merged.activity_time || null,
              title: merged.title,
              planning_group: merged.planning_group || null,
              notes: merged.notes || null,
              confirmed: merged.confirmed === "true",
            };
          })
        );
      }

      setDrafts((prev) => {
        const next = { ...prev };
        if (outcome.existing?.success) {
          for (const id of Object.keys(pending)) {
            if (!pendingIds.has(id)) delete next[id];
          }
        }
        for (const id of outcome.insertedTempIds) delete next[id];
        return next;
      });

      if (outcome.insertedTempIds.length > 0) {
        setPendingNewRows((prev) => prev.filter((r) => !outcome.insertedTempIds.includes(r.id)));
      }

      // Refetch when a Combined row was saved on the existing-row half
      // (2026-12-02, after measuring an unconditional refetch roughly
      // doubling save cost in Table Admin's grid -- saving a Combined
      // row also pushes its content out to every attending class via
      // overwriteClassesFromCombined, which changes OTHER rows and so
      // cannot be expressed by the merge above), or whenever a
      // duplicate was actually inserted (its own real id/shape only
      // exists server-side -- `addYouthActivity`'s own auto-overwrite
      // has the identical "changes other rows" problem for a Combined
      // duplicate, on top of that).
      const existingTouchedCombinedRow =
        outcome.existing?.success &&
        Object.keys(pending).some((id) => {
          if (pendingIds.has(id)) return false;
          const row = activities.find((a) => a.id === id);
          return row ? classesForCombinedGroup(row.group_name) !== null : false;
        });
      if (existingTouchedCombinedRow || outcome.insertedTempIds.length > 0) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  // --- Virtualization -------------------------------------------------
  // Window-scrolled, like every other rebuilt grid in this app: these
  // pages have no vertical scroll area of their own, and adding one
  // would fight DualScrollbar's horizontal strip. Upcoming Activities
  // in particular re-attributes each Combined row to every attending
  // class, so it can run to several hundred rows.
  const tbodyRef = useRef<HTMLTableSectionElement>(null);
  // A REF, not state -- see CallingPlanningTable's own full note on this
  // (2026-12-02 bugfix). Short version: the virtualizer is one mutable
  // instance whose options are re-applied every render, so a React state
  // value here lets two renders with different snapshots pull it two
  // ways and notify each other in a loop, which also starves every
  // useEffect in the component. A ref has no snapshots. The counter only
  // schedules ONE re-render after the first measurement, guarded so an
  // unchanged value can never fire it.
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

  if (allRows.length === 0) {
    return <p className="text-sm text-ink-muted">Nothing scheduled yet.</p>;
  }

  const table = (
    <div>
      <DualScrollbar>
      <table className="border-collapse text-sm" style={{ tableLayout: "fixed", width: totalTableWidth }}>
        <colgroup>
          {resizableColumns.map((c) => (
            <col key={c.key} style={{ width: widths[c.key] ?? DEFAULT_COLUMN_WIDTHS[c.key] }} />
          ))}
          {showDeleteColumn && <col style={{ width: DELETE_COLUMN_WIDTH }} />}
        </colgroup>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className="relative py-2 pl-2 pr-4 text-left font-mono text-[10px] uppercase tracking-wider text-ink-muted/70">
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
                  onResize={(deltaX) => resizeColumn(c.key, deltaX, MIN_COLUMN_WIDTH)}
                  onReset={() => resetColumn(c.key)}
                />
              </th>
            ))}
            {editable && (
              <th className="relative py-2 pl-2 pr-4 text-left font-mono text-[10px] uppercase tracking-wider text-ink-muted/70">
                Confirmed
                <ColumnResizeHandle
                  onResize={(deltaX) => resizeColumn("confirmed", deltaX, MIN_COLUMN_WIDTH)}
                  onReset={() => resetColumn("confirmed")}
                />
              </th>
            )}
            {showOverwriteColumn && (
              <th className="relative py-2 pl-2 pr-4 text-left font-mono text-[10px] uppercase tracking-wider text-ink-muted/70">
                Overwrite
                <ColumnResizeHandle
                  onResize={(deltaX) => resizeColumn("overwrite", deltaX, MIN_COLUMN_WIDTH)}
                  onReset={() => resetColumn("overwrite")}
                />
              </th>
            )}
            {showDeleteColumn && (
              <th className="sticky right-0 z-10 border-l border-rule/60 bg-surface px-2 py-2 text-left font-mono text-[10px] uppercase tracking-wider text-ink-muted/70">
                Delete
              </th>
            )}
          </tr>
        </thead>
        <tbody ref={tbodyRef}>
          {/* Spacer rows stand in for the height of the rows above and
              below the rendered window, keeping the real <table> and its
              <colgroup> (and so the drag-to-resize widths) intact. */}
          {paddingTop > 0 && (
            <tr aria-hidden="true">
              <td colSpan={resizableColumns.length + (showDeleteColumn ? 1 : 0)} style={{ height: paddingTop, padding: 0, border: 0 }} />
            </tr>
          )}
          {virtualRows.map((virtualRow) => {
            const row = visibleRows[virtualRow.index].original;
            // Shared between the row itself and the pinned Delete cell
            // below -- a sticky cell needs its OWN opaque background
            // (not just inherited from the <tr>), or whatever's
            // scrolled underneath it would show through as it's pinned
            // in place. Keeping both in sync off one value means the
            // pinned cell can never visually mismatch its own row.
            const rowBgClass = row.cancelled
              ? "bg-danger/5"
              : virtualRow.index % 2 === 1
                ? "bg-accent-soft"
                : "bg-surface";
            const isPendingRow = pendingIds.has(row.id);
            return (
              <tr
                key={row.id}
                data-index={virtualRow.index}
                ref={virtualizer.measureElement}
                className={["border-t border-rule/60 align-top hover:bg-accent/15", rowBgClass].join(" ")}
              >
                <td className="px-2 py-1.5 text-xs text-ink">{formatDate(row.activity_date)}</td>
                <td className="px-2 py-1.5 text-xs text-ink">
                  {editable ? (
                    <input
                      type="time"
                      value={valueOf(row, "activity_time")}
                      onChange={(e) => setDraft(row.id, "activity_time", e.target.value)}
                      className={INPUT_CLASS}
                    />
                  ) : row.activity_time ? (
                    formatTime(row.activity_time)
                  ) : (
                    "—"
                  )}
                </td>
                {showGroupColumn && <td className="px-2 py-1.5 text-xs text-ink">{row.group_name}</td>}
                <td className="px-2 py-1.5 text-xs text-ink">
                  {editable ? (
                    <input
                      type="text"
                      value={valueOf(row, "title")}
                      onChange={(e) => setDraft(row.id, "title", e.target.value)}
                      className={INPUT_CLASS}
                    />
                  ) : (
                    row.title
                  )}
                  {row.cancelled && (
                    <span className="ml-2 font-mono text-[10px] uppercase tracking-wider text-danger">Cancelled</span>
                  )}
                  {isPendingRow && (
                    <span className="ml-2 font-mono text-[10px] uppercase tracking-wider text-accent">
                      New -- not yet saved
                    </span>
                  )}
                  {!editable && showEditLinks && (
                    <div className="mt-1">
                      <a href={editHrefFor(row)} className="text-[11px] font-medium text-accent hover:underline">
                        Edit activity &rarr;
                      </a>
                    </div>
                  )}
                </td>
                {showPlanningGroupColumn && (
                  <td className="px-2 py-1.5 text-xs text-ink">
                    {editable ? (
                      <input
                        type="text"
                        value={valueOf(row, "planning_group")}
                        onChange={(e) => setDraft(row.id, "planning_group", e.target.value)}
                        placeholder="Which class is planning this"
                        className={INPUT_CLASS}
                      />
                    ) : (
                      row.planning_group ?? "—"
                    )}
                  </td>
                )}
                <td className="px-2 py-1.5 text-xs text-ink-muted">
                  {editable ? (
                    <textarea
                      value={valueOf(row, "notes")}
                      onChange={(e) => setDraft(row.id, "notes", e.target.value)}
                      rows={2}
                      className={INPUT_CLASS}
                    />
                  ) : (
                    row.notes
                  )}
                  {row.cancelled && row.cancellation_note && (
                    <div className="mt-1 text-danger">Cancelled: {row.cancellation_note}</div>
                  )}
                </td>
                {editable && (
                  <td className="px-2 py-1.5 text-center">
                    {/* No hidden "false" companion needed anymore: the
                        value is real state now, not something read back
                        off an unchecked checkbox that submits nothing. */}
                    <input
                      type="checkbox"
                      checked={valueOf(row, "confirmed") === "true"}
                      onChange={(e) => setDraft(row.id, "confirmed", e.target.checked ? "true" : "false")}
                    />
                  </td>
                )}
                {showOverwriteColumn &&
                  (() => {
                    // A pending duplicate has no real row in the
                    // database yet for this to push from -- never
                    // offered until it's actually been saved.
                    const targets = isPendingRow ? null : classesForCombinedGroup(row.group_name);
                    return (
                      <td className="px-2 py-1.5">
                        {targets && <PushToClassesButton activityId={row.id} label={targets.join(", ")} push={actions.push} />}
                      </td>
                    );
                  })()}
                {showDeleteColumn && (
                  <td className={["sticky right-0 z-10 border-l border-rule/60 px-2 py-1.5", rowBgClass].join(" ")}>
                    <div className="flex flex-col items-start gap-1">
                      {editable && (
                        <button
                          type="button"
                          onClick={() => duplicateRow(row)}
                          className="text-xs text-ink-muted hover:text-ink"
                        >
                          Duplicate
                        </button>
                      )}
                      {isPendingRow ? (
                        <button
                          type="button"
                          onClick={() => removePendingRow(row.id)}
                          className="text-xs text-danger/70 hover:text-danger"
                        >
                          Remove
                        </button>
                      ) : (
                        <DeleteActivityButton
                          activityId={realActivityId(row.id)}
                          label={row.title}
                          warnShared={realActivityId(row.id) !== row.id}
                          remove={actions.remove}
                        />
                      )}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
          {paddingBottom > 0 && (
            <tr aria-hidden="true">
              <td colSpan={resizableColumns.length + (showDeleteColumn ? 1 : 0)} style={{ height: paddingBottom, padding: 0, border: 0 }} />
            </tr>
          )}
        </tbody>
      </table>
      </DualScrollbar>

      {visibleRows.length === 0 && (
        <p className="mt-3 text-sm text-ink-muted">No activities match the current filters.</p>
      )}
    </div>
  );

  if (!editable) return table;

  // No wrapping <form> anymore: every field is controlled state, so the
  // save sends its own FormData rather than relying on the DOM. That
  // also means a virtualized (unmounted) row still saves correctly.
  const status = describeSaveOutcome(save.data, dirty);
  return (
    <div>
      {table}
      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          disabled={!dirty || save.isPending}
          onClick={() => save.mutate(drafts)}
          className="rounded bg-accent px-4 py-2 text-sm font-medium text-paper transition-colors hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-40"
        >
          {save.isPending ? "Saving..." : "Save All Changes"}
        </button>
        {/* A stale "Saved." is suppressed the instant a new save starts
            (matching the original behavior); a stale caution/danger
            message is deliberately left showing through a retry rather
            than flashing away -- see CallingPlanningTable's own
            identical choice. */}
        {status && (!save.isPending || status.tone !== "success") && (
          <p className={`text-sm ${status.tone === "danger" ? "text-danger" : status.tone === "caution" ? "text-ink" : "text-success"}`}>
            {status.text}
          </p>
        )}
        {isFetching && !save.isPending && <p className="text-xs text-ink-muted">Refreshing&hellip;</p>}
      </div>
    </div>
  );
}
