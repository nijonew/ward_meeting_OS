import { createClient } from "@/lib/supabase/server";
import { getOrCreateMeetingId } from "@/lib/data/meetings";
import { getSelectOptions } from "@/lib/data/select-options";
import { deleteStorageImageAtUrl } from "@/lib/storage/image-cleanup";
import type { MeetingTypeSlug } from "@/lib/types";
import { decodeCreateMeetingValue, type AdminColumnConfig, type AdminOption, type AdminTableConfig } from "./types";

export type AdminRow = Record<string, unknown> & { id: string };
type MutationResult = { success: true } | { error: string };

export async function getAdminRows(config: AdminTableConfig): Promise<AdminRow[]> {
  await config.sweepBeforeRead?.();

  const supabase = await createClient();
  // reverse_lookup columns have no real column on this table at all (see
  // AdminColumnConfig.reverseLookup) -- selecting one would just error.
  const realColumns = config.columns.filter((c) => c.type !== "reverse_lookup");
  const columns = ["id", ...realColumns.map((c) => c.column)].join(", ");
  let query = supabase.from(config.table).select(columns);
  // Archived rows (2026-10-30) are excluded from the everyday grid by
  // default -- see AdminTableConfig.archivedColumn's own comment.
  if (config.archivedColumn) query = query.is(config.archivedColumn, null);
  const { data, error } = config.orderBy
    ? await query.order(config.orderBy.column, { ascending: config.orderBy.ascending ?? true })
    : await query;

  if (error || !data) return [];
  return data as unknown as AdminRow[];
}

export async function getForeignKeyOptions(
  table: string,
  valueColumn: string,
  labelColumn: string
): Promise<AdminOption[]> {
  const supabase = await createClient();
  let query = supabase.from(table).select(`${valueColumn}, ${labelColumn}`).order(labelColumn);
  // Excludes archived people from every raw person-reference dropdown
  // in Table Admin (Callings' own "Current Holder" included) -- bug
  // fix, 2026-11-14, the user's own report: "archived people showing
  // up in dropdowns for callings." Scoped to the `people` table only,
  // same per-table special-casing this function already has for
  // `meetings` (see getMeetingFkOptions below) -- every other FK
  // target (meeting_types, features, etc.) has no equivalent concept
  // of "archived" and shouldn't be filtered. See getActivePeople
  // (lib/data/people.ts) for the matching fix on every bespoke page's
  // own person pickers, which don't go through this function.
  if (table === "people") {
    query = query.is("archived_at", null);
  }
  const { data } = await query;

  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    value: String(row[valueColumn]),
    label: String(row[labelColumn] ?? ""),
  }));
}

/**
 * Same idea as getForeignKeyOptions, but specifically for a "Meeting"
 * lookup: renders as a calendar (MeetingDatePicker), not a dropdown, so
 * every option carries its raw `date` for grouping onto the calendar
 * grid, and the label adds the meeting type name so two meetings on the
 * same date (different types) are still distinguishable if they ever
 * show up in the same unscoped list. meetingTypeSlug narrows the list to
 * one meeting type -- most tables that reference "a meeting" only ever
 * mean one specific type of it (e.g. every sacrament_* table means
 * Sacrament Meeting), so this also naturally rules out picking the wrong
 * meeting's date entirely, rather than just labeling it better.
 */
export async function getMeetingFkOptions(meetingTypeSlug?: string): Promise<AdminOption[]> {
  const supabase = await createClient();
  let query = supabase.from("meetings").select("id, date, meeting_types!inner(name, slug)").order("date", { ascending: false });
  if (meetingTypeSlug) query = query.eq("meeting_types.slug", meetingTypeSlug);
  const { data } = await query;

  return ((data ?? []) as unknown as {
    id: string;
    date: string;
    meeting_types: { name?: string; slug?: string }[] | { name?: string; slug?: string } | null;
  }[]).map((row) => {
    const meetingType = Array.isArray(row.meeting_types) ? row.meeting_types[0] : row.meeting_types;
    const formattedDate = new Date(`${row.date}T00:00:00`).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    const label = meetingTypeSlug ? formattedDate : `${formattedDate} — ${meetingType?.name ?? "Meeting"}`;
    return { value: row.id, label, date: row.date };
  });
}

/**
 * For every "select" column with `optionsFrom`, replaces its fallback
 * `options` with the live admin_select_options list (lib/data/select-options.ts).
 * Every other column passes through unchanged. Pulled out as its own
 * function (2026-10-31, chasing the user's own "this app is extremely
 * slow" report) so the three pages that render a config through
 * AdminTableEditor (Table Admin itself, Manage Announcements,
 * Sacrament Meeting Music Planning) can run this concurrently with
 * `getAdminRows`/`resolveForeignKeyOptions` instead of each awaiting it
 * as one more step in a strictly sequential chain -- a `select` column
 * with `optionsFrom` never affects whether anything is a foreign key,
 * so none of these three needs to wait on either of the others.
 */
export async function resolveColumnsWithLiveOptions(
  columns: AdminColumnConfig[]
): Promise<AdminColumnConfig[]> {
  return Promise.all(
    columns.map(async (c) => {
      if (c.type === "select" && c.optionsFrom) {
        return { ...c, options: await getSelectOptions(c.optionsFrom, c.options ?? []) };
      }
      return c;
    })
  );
}

/**
 * Every foreign_key column's full, unscoped option list, keyed by
 * column name -- one batched query per column, all in parallel. Reads
 * straight from the raw column list, not a `resolveColumnsWithLiveOptions`
 * result -- resolving a select column's live options never changes
 * which columns are foreign keys, so the two can run concurrently
 * instead of one waiting on the other for no reason.
 */
export async function resolveForeignKeyOptions(
  columns: AdminColumnConfig[]
): Promise<Record<string, AdminOption[]>> {
  const fkColumns = columns.filter((c) => c.type === "foreign_key" && c.foreignKey);
  const entries = await Promise.all(
    fkColumns.map(async (c) => {
      const fk = c.foreignKey!;
      const options =
        fk.table === "meetings"
          ? await getMeetingFkOptions(fk.meetingTypeSlug)
          : await getForeignKeyOptions(fk.table, fk.valueColumn, fk.labelColumn);
      return [c.column, options] as const;
    })
  );
  return Object.fromEntries(entries);
}

/**
 * For every column with `scopedBy`, computes a per-row-scope-value option
 * list: e.g. for calling_planning.release_person_id (scoped by calling_id,
 * looking up callings.current_holder_id/backup_holder_id), this returns
 * { release_person_id: { "<calling-1-id>": [holder, backup], ... } } so
 * each row can be narrowed to just its own calling's people.
 */
export async function getScopedFkOptions(
  config: AdminTableConfig,
  rows: AdminRow[]
): Promise<Record<string, Record<string, AdminOption[]>>> {
  const supabase = await createClient();
  const result: Record<string, Record<string, AdminOption[]>> = {};

  for (const col of config.columns) {
    if (!col.scopedBy || !col.foreignKey) continue;
    const { scopeColumn, lookupTable, lookupColumns } = col.scopedBy;
    const fk = col.foreignKey;

    const scopeValues = Array.from(
      new Set(rows.map((r) => r[scopeColumn]).filter((v): v is string => typeof v === "string"))
    );
    if (scopeValues.length === 0) {
      result[col.column] = {};
      continue;
    }

    const { data: lookupRows } = await supabase
      .from(lookupTable)
      .select(["id", ...lookupColumns].join(", "))
      .in("id", scopeValues);
    const typedLookupRows = (lookupRows ?? []) as unknown as Record<string, unknown>[];

    const targetIds = new Set<string>();
    for (const row of typedLookupRows) {
      for (const lc of lookupColumns) {
        const v = row[lc];
        if (typeof v === "string") targetIds.add(v);
      }
    }

    let labelsById = new Map<string, string>();
    if (targetIds.size > 0) {
      const { data: targetRows } = await supabase
        .from(fk.table)
        .select(`${fk.valueColumn}, ${fk.labelColumn}`)
        .in(fk.valueColumn, Array.from(targetIds));
      labelsById = new Map(
        ((targetRows ?? []) as unknown as Record<string, unknown>[]).map((r) => [
          String(r[fk.valueColumn]),
          String(r[fk.labelColumn] ?? ""),
        ])
      );
    }

    const byScope: Record<string, AdminOption[]> = {};
    for (const row of typedLookupRows) {
      const options: AdminOption[] = [];
      for (const lc of lookupColumns) {
        const targetId = row[lc];
        if (typeof targetId === "string" && labelsById.has(targetId)) {
          options.push({ value: targetId, label: labelsById.get(targetId)! });
        }
      }
      byScope[String(row.id)] = options;
    }
    result[col.column] = byScope;
  }

  return result;
}

/**
 * For every reverse_lookup column (e.g. People's "Calling" column --
 * callings.current_holder_id points AT a person, so there's no real
 * column on `people` to select) -- one batched query per column against
 * the real table that holds the foreign key, grouping every matching
 * row's label(s) by which of `rows` it points at. Returns
 * { "<column>": { "<this-table's-row-id>": "Elders Quorum President" } },
 * comma-joining more than one match.
 */
export async function getReverseLookupValues(
  config: AdminTableConfig,
  rows: AdminRow[]
): Promise<Record<string, Record<string, string>>> {
  const supabase = await createClient();
  const result: Record<string, Record<string, string>> = {};
  const rowIds = rows.map((r) => r.id);

  for (const col of config.columns) {
    if (!col.reverseLookup) continue;
    if (rowIds.length === 0) {
      result[col.column] = {};
      continue;
    }

    const { table, foreignKeyColumn, labelColumn } = col.reverseLookup;

    // Measured 2026-12-02: this one query was 9374ms of /admin/people's
    // 10328ms total render -- 91% of the page, and the entire reason that
    // page felt broken. The cause was `.in(foreignKeyColumn, rowIds)` with
    // all 430 People ids: 430 UUIDs is a ~16KB query string, and matching
    // against that list is far more work than the lookup itself.
    //
    // So the filter is only worth sending when the id list is genuinely
    // short (a small page of a large table). Past that it is cheaper to
    // ask for every row that has ANY holder -- the lookup table here
    // (`callings`) is a couple of hundred rows at most, orders of
    // magnitude smaller than the URL we were building -- and narrow it
    // in memory, which costs nothing.
    const MAX_IDS_WORTH_FILTERING = 100;
    const query = supabase.from(table).select(`${foreignKeyColumn}, ${labelColumn}`);
    const { data } =
      rowIds.length <= MAX_IDS_WORTH_FILTERING
        ? await query.in(foreignKeyColumn, rowIds)
        : await query.not(foreignKeyColumn, "is", null);

    // When the filter was skipped above, drop anything not actually on
    // this page. (Harmless to run either way -- with `.in` applied it
    // matches everything already.)
    const wanted = new Set(rowIds);
    const byRowId: Record<string, string[]> = {};
    for (const r of (data ?? []) as unknown as Record<string, unknown>[]) {
      const targetId = r[foreignKeyColumn];
      if (typeof targetId !== "string") continue;
      if (!wanted.has(targetId)) continue;
      (byRowId[targetId] ??= []).push(String(r[labelColumn] ?? ""));
    }

    result[col.column] = Object.fromEntries(Object.entries(byRowId).map(([id, labels]) => [id, labels.join(", ")]));
  }

  return result;
}

/**
 * Strips an incoming patch down to only columns declared in the config.
 * This is the actual security boundary for the generic editor: even if a
 * caller (or a tampered client request) sends extra fields, anything not
 * explicitly listed in the table's AdminTableConfig -- id, timestamps,
 * app-invariant columns like rotations.next_index -- never reaches the
 * update/insert call.
 *
 * Empty string is only converted to null for non-text types: a select,
 * foreign key, date, time, or number column can't take "" as a real
 * value, but a NOT NULL text column (e.g. announcements.submitted_by_email)
 * can and should -- forcing it to null there would just turn an optional
 * field into a write that fails the column's own constraint.
 *
 * "select_with_other"/"multi_select" count as text types here too --
 * both still write a plain string to a real `text` column underneath
 * (see types.ts's own doc comment on the two), so an empty selection
 * should behave exactly like clearing any other text field, not like
 * clearing a strict "select"/foreign key whose "" has no valid meaning.
 */
function sanitizePatch(config: AdminTableConfig, patch: Record<string, unknown>): Record<string, unknown> {
  const columnConfigs = new Map(config.columns.map((c) => [c.column, c]));
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    const colConfig = columnConfigs.get(key);
    if (!colConfig || colConfig.type === "reverse_lookup" || colConfig.type === "presence_indicator") continue;
    const isTextType =
      colConfig.type === "text" ||
      colConfig.type === "long_text" ||
      colConfig.type === "select_with_other" ||
      colConfig.type === "multi_select";
    clean[key] = value === "" && !isTextType ? null : value;
  }
  return clean;
}

/**
 * Resolves any `createIfMissing` meetings column that's carrying a
 * "create at this date" sentinel (see encodeCreateMeetingValue) into a
 * real meetings.id, creating that meeting (with rotations applied, same
 * as any other creation path) if it doesn't exist yet. Columns without
 * the sentinel pass through untouched.
 */
async function resolvePendingMeetingCreations(
  config: AdminTableConfig,
  patch: Record<string, unknown>
): Promise<{ patch: Record<string, unknown> } | { error: string }> {
  const resolved = { ...patch };
  for (const col of config.columns) {
    const fk = col.foreignKey;
    if (!fk?.createIfMissing || !fk.meetingTypeSlug) continue;
    const dateIso = decodeCreateMeetingValue(resolved[col.column]);
    if (dateIso === null) continue;

    const meetingId = await getOrCreateMeetingId(dateIso, fk.meetingTypeSlug as MeetingTypeSlug);
    if (!meetingId) return { error: `Could not create a meeting for ${dateIso}.` };
    resolved[col.column] = meetingId;
  }
  return { patch: resolved };
}

export async function updateAdminRow(
  config: AdminTableConfig,
  id: string,
  patch: Record<string, unknown>
): Promise<MutationResult> {
  const resolved = await resolvePendingMeetingCreations(config, patch);
  if ("error" in resolved) return resolved;

  const supabase = await createClient();
  const { error } = await supabase.from(config.table).update(sanitizePatch(config, resolved.patch)).eq("id", id);
  if (error) return { error: error.message };
  return { success: true };
}

export async function insertAdminRow(
  config: AdminTableConfig,
  patch: Record<string, unknown>
): Promise<MutationResult> {
  const resolved = await resolvePendingMeetingCreations(config, patch);
  if ("error" in resolved) return resolved;

  const supabase = await createClient();
  const { error } = await supabase.from(config.table).insert(sanitizePatch(config, resolved.patch));
  if (error) return { error: error.message };
  return { success: true };
}

/**
 * Deletes whatever Storage object(s) this row's own "image"-type
 * column(s) point at, before the row itself is gone (2026-11-01,
 * generalized alongside announcements.image_url -- see that column's
 * own doc comment in lib/admin/registry.ts for why keeping Storage
 * usage bounded matters on this project's free Supabase plan). Covers
 * every table with an "image" column through this one generic hook,
 * feedback's screenshot included, rather than a per-table special
 * case -- matches this file's own "no per-table logic" principle.
 * Best-effort: `deleteStorageImageAtUrl` swallows its own errors, so a
 * missing object or a permissions gap can never block the real row
 * delete that follows.
 */
async function cleanUpRowImages(
  supabase: Awaited<ReturnType<typeof createClient>>,
  config: AdminTableConfig,
  id: string
): Promise<void> {
  const imageColumns = config.columns.filter((c) => c.type === "image").map((c) => c.column);
  if (imageColumns.length === 0) return;

  const { data: row } = await supabase.from(config.table).select(imageColumns.join(", ")).eq("id", id).single();
  if (!row) return;

  const typedRow = row as unknown as Record<string, unknown>;
  await Promise.all(imageColumns.map((col) => deleteStorageImageAtUrl(supabase, typedRow[col] as string | null)));
}

export async function deleteAdminRow(config: AdminTableConfig, id: string): Promise<MutationResult> {
  const supabase = await createClient();
  await cleanUpRowImages(supabase, config, id);
  // Archive instead of delete (2026-10-30) -- see AdminTableConfig.archiveRpc's
  // own comment. The RPC owns every side effect; this never falls back
  // to a real delete for a table that declares one.
  if (config.archiveRpc) {
    const { error } = await supabase.rpc(config.archiveRpc, { target_id: id });
    if (error) return { error: error.message };
    return { success: true };
  }
  const { error } = await supabase.from(config.table).delete().eq("id", id);
  if (error) return { error: error.message };
  return { success: true };
}

/**
 * The three things an admin grid needs that all depend on `rows` --
 * fetched together so a client-side refetch can replace all of them at
 * once (2026-12-02, for AdminTableEditor's TanStack Query cache).
 *
 * Without bundling these, a refetch that returned only `rows` would
 * leave `reverseLookupValues` stale: a reverse_lookup column (People's
 * "Calling") has no real column on the row itself, so a newly inserted
 * or newly reassigned row would render blank until the next full page
 * render. Keeping them in one payload keeps them in step.
 */
export interface AdminGridData {
  rows: AdminRow[];
  scopedFkOptions: Record<string, Record<string, AdminOption[]>>;
  reverseLookupValues: Record<string, Record<string, string>>;
}

/** Mirrors app/admin/[table]/page.tsx's own two-wave fetch exactly:
 *  rows first, then the two things that need them, concurrently. */
export async function getAdminGridData(config: AdminTableConfig): Promise<AdminGridData> {
  const rows = await getAdminRows(config);
  const [scopedFkOptions, reverseLookupValues] = await Promise.all([
    getScopedFkOptions(config, rows),
    getReverseLookupValues(config, rows),
  ]);
  return { rows, scopedFkOptions, reverseLookupValues };
}
