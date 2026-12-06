import type { SupabaseClient } from "@supabase/supabase-js";
import { ACTIVITY_CLASSES } from "./class-activities-shared";
import type { ClassActivityRow } from "./class-activity-grid-read";
import { writeYouthActivityBatch } from "./youth-activity-write";

function rowFields(row: ClassActivityRow) {
  return {
    title: row.title, location: row.location, development_category: row.developmentCategory,
    planning_group: row.planningGroup, confirmed: row.confirmed,
  };
}

export function saveClassGrid(supabase: SupabaseClient, className: string, form: FormData, baseline: ClassActivityRow[]) {
  if (!ACTIVITY_CLASSES.includes(className)) return Promise.resolve({ error: "Choose a valid class." });
  const changes = baseline.flatMap((row) => {
    const prefix = `${row.activityDate}::${row.sourceGroupName}`;
    const field = (name: string) => form.get(`${prefix}::${name}`);
    if (field("title") === null) return [];
    const title = String(field("title") ?? "").trim();
    if (!title) return [];
    const patch = {
      title, location: String(field("location") ?? "").trim(), development_category: String(field("development_category") ?? "").trim(),
      planning_group: String(field("planning_group") ?? "").trim(), confirmed: form.getAll(`${prefix}::confirmed`).includes("true"),
    };
    const expected = rowFields(row);
    if (Object.keys(patch).every((name) => patch[name as keyof typeof patch] === expected[name as keyof typeof expected])) return [];
    return [{
      action: "class-save" as const, class: className, id: row.activityId, expected,
      patch: { ...patch, activity_date: row.activityDate, location: patch.location || null,
        development_category: patch.development_category || null, planning_group: patch.planning_group || null },
    }];
  });
  return writeYouthActivityBatch(supabase, changes);
}

export function deleteClassGridActivity(supabase: SupabaseClient, className: string, id: string) {
  return writeYouthActivityBatch(supabase, [{ action: "class-delete", class: className, id }]);
}
