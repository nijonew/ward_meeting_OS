"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import * as writes from "@/lib/data/calling-planning-write";

async function run<T>(write: (supabase: Awaited<ReturnType<typeof createClient>>) => Promise<T>) {
  const { user, profile } = await getSessionUser();
  if (!user || !hasFeature(profile, "calling_planning")) return { error: "Not authorized." };
  return write(await createClient());
}

function refreshRoster() {
  revalidatePath("/admin/people");
  revalidatePath("/admin/callings");
  revalidatePath("/callings");
}

export async function createCallingPlanningEntry(form: FormData) {
  const result = await run((supabase) => writes.createCallingPlanningEntry(supabase, form));
  if ("success" in result) revalidatePath("/calling-planning");
  return result;
}

export async function duplicateCallingPlanningEntry(form: FormData) {
  const result = await run((supabase) => writes.duplicateCallingPlanningEntry(supabase, form));
  if ("success" in result) revalidatePath("/calling-planning");
  return result;
}

export async function saveCallingPlanningGrid(_previous: unknown, form: FormData): Promise<writes.SaveGridActionResult> {
  const result = await run((supabase) => writes.saveCallingPlanningGrid(supabase, form));
  refreshRoster();
  return result;
}

export async function deleteCallingPlanningEntry(id: string) {
  const result = await run((supabase) => writes.deleteCallingPlanningEntry(supabase, id));
  if ("success" in result) revalidatePath("/calling-planning");
  return result;
}

export async function pushCallingToSacramentMeeting(id: string, _callingId: string, _previous: unknown, form: FormData): Promise<writes.SaveGridActionResult> {
  const result = await run((supabase) => writes.pushCallingToSacramentMeeting(supabase, id, form));
  if ("success" in result && result.success) {
    revalidatePath("/calling-planning");
    revalidatePath(`/meetings/${form.get("meeting_id")}/planning`);
    refreshRoster();
  }
  return result;
}
