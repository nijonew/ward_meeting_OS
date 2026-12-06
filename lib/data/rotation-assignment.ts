import type { SupabaseClient } from "@supabase/supabase-js";
import { CONDUCTING_CALLING_ORDER } from "./fixed-calling-names";

export const PERSON_AND_TEXT_ROTATION_KEYS = new Set(["spiritual_thought", "handbook_training"]);

// Keep every distinct holder so callers can detect ambiguous calling names.
export async function holdersByCallingName(
  supabase: SupabaseClient,
  names: string[]
): Promise<Map<string, string[]>> {
  const { data } = await supabase.from("callings").select("name, current_holder_id").in("name", names).eq("active", true);
  const result = new Map<string, string[]>();
  for (const row of (data ?? []) as { name: string; current_holder_id: string | null }[]) {
    if (!row.current_holder_id) continue;
    const existing = result.get(row.name);
    if (existing) {
      if (!existing.includes(row.current_holder_id)) existing.push(row.current_holder_id);
    } else {
      result.set(row.name, [row.current_holder_id]);
    }
  }
  return result;
}

export function resolveSingleHolder(holders: Map<string, string[]>, name: string): { personId: string | null; ambiguous: boolean } {
  const ids = holders.get(name);
  if (!ids || ids.length === 0) return { personId: null, ambiguous: false };
  if (ids.length > 1) return { personId: null, ambiguous: true };
  return { personId: ids[0], ambiguous: false };
}

// Preserve rotation order while resolving callings to their current holders.
export async function resolveRotationMemberIds(
  supabase: SupabaseClient,
  members: { person_id: string | null; calling_id: string | null; sort_order: number }[]
): Promise<string[]> {
  const sorted = [...members].sort((a, b) => a.sort_order - b.sort_order);
  const callingIds = Array.from(new Set(sorted.map((m) => m.calling_id).filter((id): id is string => Boolean(id))));

  let holderByCallingId = new Map<string, string | null>();
  if (callingIds.length > 0) {
    const { data } = await supabase.from("callings").select("id, current_holder_id").in("id", callingIds);
    holderByCallingId = new Map(((data ?? []) as { id: string; current_holder_id: string | null }[]).map((c) => [c.id, c.current_holder_id]));
  }

  const resolved: string[] = [];
  for (const m of sorted) {
    if (m.calling_id) {
      const holderId = holderByCallingId.get(m.calling_id);
      if (holderId) resolved.push(holderId);
      continue;
    }
    if (m.person_id) resolved.push(m.person_id);
  }
  return resolved;
}

async function applyFixedSacramentRoles(
  supabase: SupabaseClient,
  meetingId: string,
  date: string
): Promise<void> {
  const holders = await holdersByCallingName(supabase, CONDUCTING_CALLING_ORDER);

  const monthIndex = new Date(`${date}T00:00:00`).getMonth() % 3;
  const roles: { role: string; personId: string | null }[] = [
    { role: "presiding", personId: resolveSingleHolder(holders, "Bishop").personId },
    { role: "conducting", personId: resolveSingleHolder(holders, CONDUCTING_CALLING_ORDER[monthIndex]).personId },
  ];

  // A brand-new meeting never has an existing row for either role, so
  // both inserts can go in one batched call instead of two sequential
  // ones -- a small win on its own, but this runs inside
  // generateMeetingsFromRules' own per-meeting loop too, where it was
  // compounding into a real delay the one time a bulk Generate actually
  // creates several meetings at once.
  const toInsert = roles
    .filter((r) => r.personId)
    .map((r) => ({ meeting_id: meetingId, role: r.role, assigned_to_id: r.personId as string }));
  if (toInsert.length > 0) {
    await supabase.from("sacrament_assignments").insert(toInsert);
  }
}

export async function assignNewMeetingRotations(supabase: SupabaseClient, meetingId: string, meetingTypeId: string, meetingTypeSlug: string): Promise<void> {
  const isSacrament = meetingTypeSlug === "sacrament-meeting";

  if (isSacrament) {
    const { data: meetingRow } = await supabase.from("meetings").select("date").eq("id", meetingId).single();
    if (meetingRow?.date) await applyFixedSacramentRoles(supabase, meetingId, meetingRow.date);
  }

  const { data: rotations } = await supabase
    .from("rotations")
    .select("id, element_key, rotation_members(person_id, calling_id, sort_order)")
    .eq("meeting_type_id", meetingTypeId);

  if (!rotations) return;

  const roleTable = isSacrament ? "sacrament_assignments" : "bishopric_assignments";

  for (const row of rotations as unknown[]) {
    const r = row as {
      id: string;
      element_key: string;
      rotation_members: { person_id: string | null; calling_id: string | null; sort_order: number }[] | null;
    };

    // Conducting is now set by applyFixedSacramentRoles above, not this
    // generic pointer -- skip it here so a Sacrament Meeting doesn't end
    // up with two conflicting "conducting" assignment rows. (Its
    // `rotations` config row, if still configured, is simply unused now.)
    if (isSacrament && r.element_key === "conducting") continue;

    if ((r.rotation_members ?? []).length === 0) continue;
    const memberIds = await resolveRotationMemberIds(supabase, r.rotation_members ?? []);
    if (memberIds.length === 0) continue; // all calling-based members are currently vacant

    const target = PERSON_AND_TEXT_ROTATION_KEYS.has(r.element_key) ? "element_notes" : roleTable;

    const { error } = await supabase.rpc("apply_rotation_assignment", {
      p_rotation_id: r.id,
      p_meeting_id: meetingId,
      p_element_key: r.element_key,
      p_target: target,
      p_member_ids: memberIds,
    });

    if (error) {
      // Best-effort, matching this function's existing behavior (one
      // rotation failing shouldn't stop the rest from being applied) --
      // but now at least surfaced instead of silently swallowed, since
      // the two writes this replaces never checked their errors either.
      console.error(`applyRotationsToNewMeeting: rotation ${r.id} (${r.element_key}) failed:`, error.message);
    }
  }
}
