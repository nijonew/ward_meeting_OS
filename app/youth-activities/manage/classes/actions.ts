"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import { deleteClassGridActivity, saveClassGrid } from "@/lib/data/class-activity-write";
import type { ClassActivityRow } from "@/lib/data/class-activity-grid-read";

type ActionResult = { success: true } | { error: string };

function refreshActivities() {
  for (const path of ["/youth-activities/upcoming", "/youth-activities/combined-ym", "/youth-activities/combined-yw", "/youth-activities/combined-ym-yw", "/events"]) {
    revalidatePath(path);
  }
}

export async function saveClassActivityGrid(className: string, form: FormData, baseline: ClassActivityRow[]): Promise<ActionResult> {
  const { profile } = await getSessionUser();
  if (!hasFeature(profile, "youth_activity_planning")) return { error: "Not authorized." };
  const result = await saveClassGrid(await createClient(), className, form, baseline);
  if ("success" in result) refreshActivities();
  return result;
}

export async function deleteClassActivity(className: string, id: string): Promise<ActionResult> {
  const { profile } = await getSessionUser();
  if (!hasFeature(profile, "youth_activity_planning")) return { error: "Not authorized." };
  const result = await deleteClassGridActivity(await createClient(), className, id);
  if ("success" in result) refreshActivities();
  return result;
}
