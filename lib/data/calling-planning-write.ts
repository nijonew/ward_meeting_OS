import type { SupabaseClient } from "@supabase/supabase-js";
import { applyCallingRosterSync } from "./calling-roster-sync";

type ActionResult = { success: true } | { error: string };
export type SaveGridActionResult = { error?: string; success?: boolean };

export async function createCallingPlanningEntry(supabase: SupabaseClient, formData: FormData): Promise<ActionResult> {
  const callingId = String(formData.get("calling_id") ?? "");
  if (!callingId) return { error: "Choose a calling." };

  const dateInitiated = String(formData.get("date_initiated") ?? "") || null;

  // Start the release side with the current holder.
  const { data: calling, error: callingError } = await supabase
    .from("callings")
    .select("current_holder_id")
    .eq("id", callingId)
    .maybeSingle();
  if (callingError || !calling) return { error: "Could not load the calling." };
  const currentHolderId = (calling as { current_holder_id: string | null } | null)?.current_holder_id ?? null;

  const { error } = await supabase.from("calling_planning").insert({
    calling_id: callingId,
    date_initiated: dateInitiated,
    release_person_id: currentHolderId,
    release_status: currentHolderId ? "to_be_released" : "previously_vacant",
  });

  if (error) return { error: error.message };
  return { success: true };
}

export async function duplicateCallingPlanningEntry(supabase: SupabaseClient, formData: FormData): Promise<ActionResult> {
  const callingId = String(formData.get("calling_id") ?? "");
  if (!callingId) return { error: "Choose a calling." };

  const dateInitiated = String(formData.get("date_initiated") ?? "") || null;
  const candidateIds = formData.getAll("candidate_person_ids").map(String).filter(Boolean);
  const callingStatus = String(formData.get("calling_status") ?? "") || "discussing";
  const notes = String(formData.get("notes") ?? "") || null;
  const releasePersonId = String(formData.get("release_person_id") ?? "") || null;
  const releaseStatus = String(formData.get("release_status") ?? "") || "previously_vacant";

  const { error } = await supabase.from("calling_planning").insert({
    calling_id: callingId,
    date_initiated: dateInitiated,
    candidate_person_ids: candidateIds,
    calling_status: callingStatus,
    notes,
    release_person_id: releasePersonId,
    release_status: releaseStatus,
  });

  if (error) return { error: error.message };
  return { success: true };
}

/** Grid field names are "<planningId>::<fieldKey>" so one <form> can
 *  carry every row's every field at once, same convention as the
 *  Assignment Rotations and Teaching Calendar grids. */
function parseFieldName(name: string): { planningId: string; field: string } | null {
  const idx = name.indexOf("::");
  if (idx === -1) return null;
  return { planningId: name.slice(0, idx), field: name.slice(idx + 2) };
}

const EDITABLE_FIELDS = [
  "calling_id",
  "date_initiated",
  "calling_status",
  "notes",
  "release_person_id",
  "release_status",
] as const;

type RowPatch = Partial<Omit<StoredRow, "id" | "candidate_person_ids">> & { candidate_person_ids?: string[] };

/** The columns `saveCallingPlanningGrid` compares a submitted row
 *  against, to tell whether it actually changed -- see that function's
 *  own 2026-11-21 performance-fix comment. */
interface StoredRow {
  id: string;
  calling_id: string | null;
  date_initiated: string | null;
  calling_status: string;
  notes: string | null;
  release_person_id: string | null;
  release_status: string;
  candidate_person_ids: string[] | null;
}

/** Order-insensitive array equality -- `candidate_person_ids` can come
 *  back from the DB in a different order than the multi-select's own
 *  hidden inputs submitted it in, which isn't a real change. */
function sameIdSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((v, i) => v === sortedB[i]);
}

export async function saveCallingPlanningGrid(supabase: SupabaseClient, formData: FormData): Promise<SaveGridActionResult> {
  const byRow = new Map<string, RowPatch>();
  const seenNames = new Set<string>();

  for (const [name] of formData.entries()) {
    if (seenNames.has(name)) continue;
    seenNames.add(name);

    const parsed = parseFieldName(name);
    if (!parsed) continue;

    if (parsed.field === "candidate_person_ids") {
      const patch = byRow.get(parsed.planningId) ?? {};
      patch.candidate_person_ids = formData.getAll(name).map(String).filter(Boolean);
      byRow.set(parsed.planningId, patch);
      continue;
    }

    if (!EDITABLE_FIELDS.includes(parsed.field as (typeof EDITABLE_FIELDS)[number])) continue;
    const patch = byRow.get(parsed.planningId) ?? {};
    const field = parsed.field as (typeof EDITABLE_FIELDS)[number];
    const value = String(formData.get(name)).trim();
    if (field === "calling_status") patch.calling_status = value || "discussing";
    else if (field === "release_status") patch.release_status = value || "previously_vacant";
    else patch[field] = value || null;
    byRow.set(parsed.planningId, patch);
  }

  // Omitted fields belong to the stored row. Submitted blank statuses use their defaults.
  const rowIds = Array.from(byRow.keys());
  const { data: storedRows, error: fetchError } =
    rowIds.length > 0
      ? await supabase
          .from("calling_planning")
          .select("id, calling_id, date_initiated, calling_status, notes, release_person_id, release_status, candidate_person_ids")
          .in("id", rowIds)
      : { data: [] as StoredRow[], error: null };
  if (fetchError) return { error: fetchError.message };

  const storedById = new Map((storedRows ?? []).map((r) => [r.id as string, r as StoredRow]));

  if (rowIds.some((id) => !storedById.has(id))) {
    return { error: "A calling change was removed. Refresh the page and try again." };
  }
  const changedRows = rowIds.flatMap((planningId) => {
    const stored = storedById.get(planningId)!;
    const submitted = byRow.get(planningId)!;
    const patch: RowPatch = {};
    for (const field of EDITABLE_FIELDS) {
      const value = submitted[field];
      if (value === undefined || value === stored[field]) continue;
      if (field === "calling_status" || field === "release_status") patch[field] = value ?? stored[field];
      else patch[field] = value;
    }
    if (submitted.candidate_person_ids && !sameIdSet(stored.candidate_person_ids ?? [], submitted.candidate_person_ids)) {
      patch.candidate_person_ids = submitted.candidate_person_ids;
    }
    const merged = { ...stored, ...patch };
    return merged.calling_id && Object.keys(patch).length ? [{ planningId, patch, merged }] : [];
  });

  if (changedRows.length === 0) {
    return { success: true };
  }

  // Calling names for warnings, scoped to only the rows actually being
  // written now (not every row in the grid).
  const callingIds = Array.from(new Set(changedRows.map(({ merged }) => merged.calling_id).filter((id): id is string => Boolean(id))));
  const { data: callingRows } = callingIds.length > 0
    ? await supabase.from("callings").select("id, name").in("id", callingIds)
    : { data: [] as { id: string; name: string }[] };
  const callingNameById = new Map((callingRows ?? []).map((c) => [c.id, c.name]));

  const rowResults = await Promise.all(
    changedRows.map(async ({ planningId, patch, merged }) => {
      const { error } = await supabase
        .from("calling_planning")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", planningId);
      if (error) return { updateError: error.message, syncError: null as string | null };

      const syncNeeded = patch.calling_id !== undefined || patch.calling_status !== undefined ||
        patch.candidate_person_ids !== undefined || patch.release_person_id !== undefined || patch.release_status !== undefined;
      if (!syncNeeded) return { updateError: null, syncError: null };

      const syncError = await applyCallingRosterSync(supabase, {
        calling_id: merged.calling_id as string,
        calling_status: merged.calling_status,
        candidate_person_ids: merged.candidate_person_ids ?? [],
        release_person_id: merged.release_person_id,
        release_status: merged.release_status,
      });
      return {
        updateError: null as string | null,
        syncError: syncError ? `${callingNameById.get(merged.calling_id as string) ?? "a calling"} (${syncError.error})` : null,
      };
    })
  );

  const updateFailures = rowResults.filter((r) => r.updateError).map((r) => r.updateError as string);
  const syncWarnings = rowResults.filter((r) => r.syncError).map((r) => r.syncError as string);

  if (updateFailures.length > 0) {
    const savedCount = rowResults.length - updateFailures.length;
    return {
      error:
        savedCount > 0
          ? `Saved ${savedCount} of ${rowResults.length} changed row(s). ${updateFailures.length} failed: ${updateFailures.join("; ")}`
          : updateFailures.join("; "),
    };
  }

  if (syncWarnings.length > 0) {
    return {
      success: true,
      error: `Saved the calling changes. Couldn’t update the roster for ${syncWarnings.join(", ")}.`,
    };
  }

  return { success: true };
}

export async function deleteCallingPlanningEntry(supabase: SupabaseClient, planningId: string): Promise<ActionResult> {
  const { error } = await supabase.from("calling_planning").delete().eq("id", planningId);

  if (error) return { error: error.message };
  return { success: true };
}

export async function pushCallingToSacramentMeeting(
  supabase: SupabaseClient, planningId: string, form: FormData,
): Promise<SaveGridActionResult> {
  const meetingId = form.get("meeting_id");
  if (typeof meetingId !== "string" || !meetingId) return { error: "Choose a meeting." };
  const { error } = await supabase.rpc("announce_calling_change", { p_plan_id: planningId, p_meeting_id: meetingId });
  return error ? { error: error.message } : { success: true };
}
