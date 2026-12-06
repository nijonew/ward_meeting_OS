import type { SupabaseClient } from "@supabase/supabase-js";
type ActionResult = { success: true } | { error: string };

type Operation = { action: "add" | "edit" | "push" | "delete" | "class-save" | "class-delete"; id?: string | null; class?: string; patch?: Record<string, unknown>; expected?: Record<string, unknown> };

export async function writeYouthActivityBatch(supabase: SupabaseClient, operations: Operation[]): Promise<ActionResult> {
  if (!operations.length) return { success: true };
  const { error } = await supabase.rpc("save_youth_activity_batch", { p_operations: operations });
  return error ? { error: ["22023", "40001", "P0002", "42501"].includes(error.code) ? error.message : "Could not save youth activities." } : { success: true };
}

export async function addYouthActivity(supabase: SupabaseClient, formData: FormData): Promise<ActionResult> {

  const activity_date = formData.get("activity_date") as string;
  const activity_time = (formData.get("activity_time") as string) || null;
  const title = String(formData.get("title") ?? "").trim();
  const group_name = formData.get("group_name") as string;
  const location = (formData.get("location") as string) || null;
  const development_category = (formData.get("development_category") as string) || null;
  const planning_group = (formData.get("planning_group") as string) || null;
  const youth_lead = (formData.get("youth_lead") as string) || null;
  const advisor_lead = (formData.get("advisor_lead") as string) || null;
  const notes = (formData.get("notes") as string) || null;

  if (activity_time && !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(activity_time)) return { error: "Enter a valid activity time." };
  if (!activity_date || !title || !group_name) {
    return { error: "Date, title, and group are required." };
  }

  return writeYouthActivityBatch(supabase, [{ action: "add", patch: {
    activity_date, activity_time, title, group_name, location, development_category, planning_group,
    youth_lead, advisor_lead, notes,
  } }]);
}

export async function deleteYouthActivity(supabase: SupabaseClient, id: string): Promise<ActionResult> {
  return writeYouthActivityBatch(supabase, [{ action: "delete", id }]);
}

export async function pushCombinedActivityToClasses(supabase: SupabaseClient, id: string): Promise<ActionResult> {
  return writeYouthActivityBatch(supabase, [{ action: "push", id }]);
}

export async function saveActivityGrid(
  supabase: SupabaseClient,
  formData: FormData
): Promise<{ error?: string; success?: boolean }> {

  type Fields = { activity_time: string; title: string; planning_group: string; notes: string; confirmed: string };
  const COLUMNS = ["activity_time", "title", "planning_group", "notes", "confirmed"];
  const byId = new Map<string, Fields>();

  for (const [name, value] of formData.entries()) {
    const parts = name.split("::");
    if (parts.length !== 2) continue;
    const [id, column] = parts;
    if (!COLUMNS.includes(column)) continue;
    const fields = byId.get(id) ?? { activity_time: "", title: "", planning_group: "", notes: "", confirmed: "false" };
    fields[column as keyof Fields] = String(value).trim();
    byId.set(id, fields);
  }

  if (byId.size === 0) return { success: true };

  for (const [, fields] of byId.entries()) {
    if (!fields.title) return { error: "Title cannot be blank." };
    if (fields.activity_time && !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(fields.activity_time)) return { error: "Enter a valid activity time." };
  }

  const ids = Array.from(byId.keys());
  const { data: existingRows, error: fetchError } = await supabase
    .from("youth_activities")
    .select(
      "id, activity_date, group_name, activity_time, title, location, development_category, planning_group, notes, confirmed, youth_lead, advisor_lead"
    )
    .in("id", ids);
  if (fetchError) return { error: fetchError.message };

  type ExistingRow = {
    id: string;
    activity_date: string;
    group_name: string;
    activity_time: string | null;
    title: string;
    location: string | null;
    development_category: string | null;
    planning_group: string | null;
    notes: string | null;
    confirmed: boolean;
    youth_lead: string | null;
    advisor_lead: string | null;
  };
  const existingById = new Map(((existingRows ?? []) as ExistingRow[]).map((r) => [r.id, r]));
  if (existingById.size !== byId.size) return { error: "An activity no longer exists. Refresh the list before saving." };

  // `<input type="time">` always submits "HH:MM" (no seconds), while
  // Postgres's own `time` column normalizes storage to "HH:MM:SS" --
  // comparing the two directly would make an untouched row's own time
  // look "changed" on every single save.
  const normalizeTime = (t: string | null | undefined): string => (t ? t.slice(0, 5) : "");

  const changedIds = Array.from(byId.entries()).filter(([id, fields]) => {
    const existing = existingById.get(id);
    if (!existing) return true;
    return (
      normalizeTime(existing.activity_time) !== normalizeTime(fields.activity_time) ||
      existing.title !== fields.title ||
      (existing.planning_group ?? "") !== fields.planning_group ||
      (existing.notes ?? "") !== fields.notes ||
      existing.confirmed !== (fields.confirmed === "true")
    );
  });

  if (changedIds.length === 0) return { success: true };

  return writeYouthActivityBatch(supabase, changedIds.map(([id, fields]) => ({
    action: "edit", id, patch: {
      activity_time: fields.activity_time || null, title: fields.title,
      planning_group: fields.planning_group || null, notes: fields.notes || null, confirmed: fields.confirmed === "true",
    },
  })));
}
