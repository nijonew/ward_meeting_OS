"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";

// Same "no server-side check existed before this" caution as every
// other youth-activity action in this app (see
// app/youth-activities/actions.ts's own identical helper) -- re-checked
// here too, since this is a brand-new entry point, not copied from one
// that already had it.
async function requireYouthActivityPlanningFeature(): Promise<{ error: string } | null> {
  const { profile } = await getSessionUser();
  if (!hasFeature(profile, "youth_activity_planning")) return { error: "Not authorized." };
  return null;
}

function revalidate() {
  revalidatePath("/youth-activities/manage/rotations");
}

/** Saves all 12 months of one rotation at once -- one row per
 *  (rotation, month 1-12), `group_name` left null for "not yet
 *  decided." Keyed purely by month-of-year, so the same 12-month plan
 *  this writes automatically repeats every year with no further
 *  action needed -- "unless changed" is just submitting this form
 *  again later. */
export async function saveRotationMonths(
  _prevState: unknown,
  formData: FormData
): Promise<{ error?: string; success?: boolean }> {
  const denied = await requireYouthActivityPlanningFeature();
  if (denied) return denied;

  const rotationId = String(formData.get("rotation_id") ?? "");
  if (!rotationId) return { error: "Missing rotation." };

  const rows = [];
  for (let month = 1; month <= 12; month++) {
    const groupName = (formData.get(`month_${month}`) as string | null) ?? "";
    rows.push({ rotation_id: rotationId, month_of_year: month, group_name: groupName || null });
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("youth_activity_rotation_months")
    .upsert(rows, { onConflict: "rotation_id,month_of_year" });
  if (error) return { error: error.message };

  revalidate();
  return { success: true };
}
