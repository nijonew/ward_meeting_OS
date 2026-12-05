"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import { writeSortOrder } from "@/lib/data/reorder";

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

export async function addRotationGroup(rotationId: string, groupName: string): Promise<{ error?: string }> {
  const denied = await requireYouthActivityPlanningFeature();
  if (denied) return denied;
  if (!groupName) return { error: "Choose a class to add." };

  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("youth_activity_rotation_members")
    .select("sort_order")
    .eq("rotation_id", rotationId)
    .order("sort_order", { ascending: false })
    .limit(1);
  const nextSortOrder = ((existing?.[0]?.sort_order as number | undefined) ?? -10) + 10;

  const { error } = await supabase
    .from("youth_activity_rotation_members")
    .insert({ rotation_id: rotationId, group_name: groupName, sort_order: nextSortOrder });
  if (error) return { error: error.message };

  revalidate();
  return {};
}

export async function removeRotationGroup(memberId: string): Promise<{ error?: string }> {
  const denied = await requireYouthActivityPlanningFeature();
  if (denied) return denied;

  const supabase = await createClient();
  const { error } = await supabase.from("youth_activity_rotation_members").delete().eq("id", memberId);
  if (error) return { error: error.message };

  revalidate();
  return {};
}

export async function setRotationGroupOrder(rotationId: string, orderedIds: string[]): Promise<{ error?: string }> {
  const denied = await requireYouthActivityPlanningFeature();
  if (denied) return denied;

  const supabase = await createClient();
  const result = await writeSortOrder(supabase, "youth_activity_rotation_members", "id", orderedIds, {
    rotation_id: rotationId,
  });
  if (result.error) return result;

  revalidate();
  return {};
}

/** Each of the three rotations' own by-month anchor (migration 118) --
 *  the real calendar month its lowest-sort_order member is assigned
 *  to. Everything else cycles forward/backward from here; see
 *  lib/data/month-rotation.ts's own doc comment. */
export async function setRotationAnchorMonth(rotationId: string, anchorMonth: string): Promise<{ error?: string }> {
  const denied = await requireYouthActivityPlanningFeature();
  if (denied) return denied;
  if (!anchorMonth) return { error: "Choose a month." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("youth_activity_rotations")
    .update({ anchor_month: anchorMonth })
    .eq("id", rotationId);
  if (error) return { error: error.message };

  revalidate();
  return {};
}
