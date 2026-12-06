"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import { RABNM_PLANNING_TYPES } from "@/lib/data/sacrament-constants";

type ActionResult = { success: true } | { error: string };

const VALID_TYPES = new Set<string>(RABNM_PLANNING_TYPES.map((t) => t.value));

async function requireRabnmFeature(): Promise<ActionResult | null> {
  const { profile } = await getSessionUser();
  if (!hasFeature(profile, "sacrament_rabnm")) return { error: "Not authorized." };
  return null;
}

function revalidateAll() {
  revalidatePath("/rabnm-planning");
}

/**
 * Adds one row to the standing RABNM planning pool (migration 082) --
 * the simple add-a-row half of this page, matching Teaching Program's
 * own "add a row, nothing to save separately" simplicity rather than
 * the grid's dirty-tracking/Save-All-Changes pattern. `type` comes from
 * the category section the form was submitted from, not a dropdown on
 * the form itself -- each of the 5 sections on /rabnm-planning adds
 * directly into its own category.
 */
export async function addRabnmPlanningItem(formData: FormData): Promise<ActionResult> {
  const denied = await requireRabnmFeature();
  if (denied) return denied;

  const type = String(formData.get("type") ?? "");
  if (!VALID_TYPES.has(type)) return { error: "Unknown category." };

  const detail = String(formData.get("detail") ?? "").trim() || null;
  const eventDate = String(formData.get("event_date") ?? "").trim() || null;
  const plannedMeetingDate = String(formData.get("planned_meeting_date") ?? "").trim() || null;
  const babyName = String(formData.get("baby_name") ?? "").trim() || null;
  const personIds = formData.getAll("person_ids").map(String).filter(Boolean);

  const supabase = await createClient();
  const { error } = await supabase.rpc("edit_rabnm_plan", {
    p_action: "create", p_type: type, p_detail: detail, p_event_date: eventDate,
    p_planned_date: plannedMeetingDate, p_baby_name: babyName, p_person_ids: personIds,
  });
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

/**
 * Removes a not-yet-announced pool row outright -- `sacrament_rabnm_planning_people`
 * cleans up via its own `on delete cascade`. Only reachable for a row
 * this page is still showing (announced_meeting_id is null); a row
 * already pulled into a meeting is removed from Ward Business instead
 * (removeRabnmPlanningFromMeeting), which is what puts it back here.
 */
export async function removeRabnmPlanningItem(id: string): Promise<ActionResult> {
  const denied = await requireRabnmFeature();
  if (denied) return denied;

  const supabase = await createClient();
  const { error } = await supabase.rpc("edit_rabnm_plan", { p_action: "remove", p_plan_id: id });
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}
