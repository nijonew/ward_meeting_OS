import type { SupabaseClient } from "@supabase/supabase-js";
import { classesForCombinedGroup } from "./class-activities-shared";
type ActionResult = { success: true } | { error: string };

export type CombinedActivitySource = {
  activity_date: string;
  activity_time: string | null;
  title: string;
  location: string | null;
  development_category: string | null;
  youth_lead: string | null;
  advisor_lead: string | null;
  notes: string | null;
  group_name: string;
};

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

  const { error } = await supabase.from("youth_activities").insert({
    activity_date,
    activity_time,
    title,
    group_name,
    location,
    development_category,
    planning_group,
    youth_lead,
    advisor_lead,
    notes,
    status: "published",
  });

  if (error) {
    return { error: error.message };
  }

  // Auto-overwrite on add (2026-10-16, the user's own confirmed choice
  // after reporting "I added a combined YM/YW activity and it didn't
  // overwrite the existing activities of the groups on that date" --
  // asked directly whether Add should also overwrite automatically
  // rather than requiring the separate button every time, and the
  // answer was yes). A no-op (returns success immediately) for a
  // non-Combined group_name -- see overwriteClassesFromCombined's own
  // comment for exactly what this does and doesn't touch; the manual
  // "Overwrite" button stays, for re-syncing a Combined row's *later*
  // edits out to the classes, which this add-time call can't cover.
  const overwriteResult = await overwriteClassesFromCombined(supabase, {
    activity_date,
    activity_time,
    title,
    location,
    development_category,
    youth_lead,
    advisor_lead,
    notes,
    group_name,
  });
  if ("error" in overwriteResult) return overwriteResult;

  return { success: true };
}

export async function overwriteClassesFromCombined(
  supabase: SupabaseClient,
  source: CombinedActivitySource
): Promise<ActionResult> {
  const targets = classesForCombinedGroup(source.group_name);
  if (!targets) return { success: true };

  const { data: existingRows, error: existingError } = await supabase
    .from("youth_activities")
    .select("id, group_name")
    .eq("activity_date", source.activity_date)
    .in("group_name", targets);

  if (existingError) return { error: existingError.message };

  const existingIdByGroup = new Map(
    ((existingRows ?? []) as { id: string; group_name: string }[]).map((r) => [r.group_name, r.id])
  );

  const copiedFields = {
    activity_time: source.activity_time,
    title: source.title,
    location: source.location,
    development_category: source.development_category,
    youth_lead: source.youth_lead,
    advisor_lead: source.advisor_lead,
    notes: source.notes,
  };

  const results = await Promise.all(
    targets.map((groupName) => {
      const existingId = existingIdByGroup.get(groupName);
      if (existingId) {
        return supabase.from("youth_activities").update(copiedFields).eq("id", existingId);
      }
      return supabase.from("youth_activities").insert({
        activity_date: source.activity_date,
        group_name: groupName,
        status: "published",
        ...copiedFields,
      });
    })
  );

  const failed = results.find((r) => r.error);
  if (failed?.error) return { error: failed.error.message };
  return { success: true };
}

export async function deleteYouthActivity(supabase: SupabaseClient, activityId: string): Promise<ActionResult> {
  const { error } = await supabase.from("youth_activities").delete().eq("id", activityId);
  if (error) return { error: error.message };

  return { success: true };
}

export async function pushCombinedActivityToClasses(supabase: SupabaseClient, activityId: string): Promise<ActionResult> {
  const { data: source, error: fetchError } = await supabase
    .from("youth_activities")
    .select("activity_date, activity_time, title, location, development_category, youth_lead, advisor_lead, notes, group_name")
    .eq("id", activityId)
    .maybeSingle();

  if (fetchError) return { error: fetchError.message };
  if (!source) return { error: "Could not find that activity." };
  if (!classesForCombinedGroup(source.group_name as string)) return { error: "Not a Combined activity." };

  const result = await overwriteClassesFromCombined(supabase, source as CombinedActivitySource);
  if ("error" in result) return result;

  // Bug fix (2026-10-16, the user's own report: "I added a combined
  // YM/YW activity and it didn't overwrite the existing activities of
  // the groups on that date") -- this only ever revalidated the
  // per-class management page, never the other pages that also render
  // youth_activities data (Upcoming Activities' explodeActivitiesByClass
  // in particular now prefers each class's own row over the Combined
  // one it was just overwritten with -- see resolveForClass's own
  // precedence comment -- so those pages could keep showing stale,
  // pre-overwrite data until a manual reload even though the write
  // itself succeeded).
  return { success: true };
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

  const results = await Promise.all(
    changedIds.map(([id, fields]) =>
      supabase
        .from("youth_activities")
        .update({
          activity_time: fields.activity_time || null,
          title: fields.title,
          planning_group: fields.planning_group || null,
          notes: fields.notes || null,
          confirmed: fields.confirmed === "true",
        })
        .eq("id", id)
    )
  );

  const failed = results.find((r) => r.error);
  if (failed?.error) return { error: failed.error.message };

  const overwriteResults = await Promise.all(
    changedIds
      .filter(([id]) => classesForCombinedGroup(existingById.get(id)?.group_name ?? "") !== null)
      .map(([id, fields]) => {
        const existing = existingById.get(id)!;
        return overwriteClassesFromCombined(supabase, {
          activity_date: existing.activity_date,
          activity_time: fields.activity_time || null,
          title: fields.title,
          location: existing.location,
          development_category: existing.development_category,
          youth_lead: existing.youth_lead,
          advisor_lead: existing.advisor_lead,
          notes: fields.notes || null,
          group_name: existing.group_name,
        });
      })
  );
  const overwriteFailed = overwriteResults.find((r) => "error" in r);
  if (overwriteFailed && "error" in overwriteFailed) return { error: overwriteFailed.error };

  return { success: true };
}
