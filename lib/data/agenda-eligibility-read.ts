import type { SupabaseClient } from "@supabase/supabase-js";
import type { MeetingTypeSlug } from "@/lib/types";
import type { PersonOption } from "./people";
import { fixedCallingNamesForKey } from "./fixed-calling-names";

export async function computeEligiblePersonIds(
  supabase: SupabaseClient,
  eligibilitySource: "standing_attendees" | "calling_names" | "manual",
  eligibilityCallingNames: string[] | null,
  meetingTypeId: string
): Promise<string[]> {
  if (eligibilitySource === "calling_names") {
    const names = eligibilityCallingNames ?? [];
    const { data: callings } = await supabase
      .from("callings")
      .select("current_holder_id")
      .in("name", names)
      .eq("active", true);

    return Array.from(
      new Set(
        ((callings ?? []) as { current_holder_id: string | null }[])
          .map((c) => c.current_holder_id)
          .filter((id): id is string => Boolean(id))
      )
    );
  }

  if (eligibilitySource === "standing_attendees") {
    const { data: rows } = await supabase
      .from("meeting_type_members")
      .select("callings(current_holder_id)")
      .eq("meeting_type_id", meetingTypeId);

    return Array.from(
      new Set(
        ((rows ?? []) as unknown[])
          .map((row) => {
            const r = row as { callings: { current_holder_id: string | null }[] | { current_holder_id: string | null } | null };
            const calling = Array.isArray(r.callings) ? r.callings[0] : r.callings;
            return calling?.current_holder_id ?? null;
          })
          .filter((id): id is string => Boolean(id))
      )
    );
  }

  return [];
}

export async function computeEligiblePersonIdsForFixedCalling(
  supabase: SupabaseClient,
  exactNames: string[],
  prefixes: string[]
): Promise<string[]> {
  const ids = new Set<string>();

  if (exactNames.length > 0) {
    const { data } = await supabase.from("callings").select("current_holder_id").in("name", exactNames).eq("active", true);
    for (const row of (data ?? []) as { current_holder_id: string | null }[]) {
      if (row.current_holder_id) ids.add(row.current_holder_id);
    }
  }

  for (const prefix of prefixes) {
    const { data } = await supabase.from("callings").select("current_holder_id").ilike("name", `${prefix}%`).eq("active", true);
    for (const row of (data ?? []) as { current_holder_id: string | null }[]) {
      if (row.current_holder_id) ids.add(row.current_holder_id);
    }
  }

  return Array.from(ids);
}

export async function readEligiblePeopleByElementKey(
  supabase: SupabaseClient,
  meetingTypeSlug: MeetingTypeSlug,
  meetingTypeId: string,
  elementKeys: string[]
): Promise<Record<string, PersonOption[] | null>> {
  const result: Record<string, PersonOption[] | null> = {};

  const fixedKeys = elementKeys.filter((k) => fixedCallingNamesForKey(meetingTypeSlug, k) !== null);
  const fixedResults = await Promise.all(
    fixedKeys.map(async (key) => {
      const names = fixedCallingNamesForKey(meetingTypeSlug, key)!;
      const ids = await computeEligiblePersonIdsForFixedCalling(supabase, names.exact, names.prefixes);
      return [key, await personOptionsByIds(supabase, ids)] as const;
    })
  );
  for (const [key, options] of fixedResults) result[key] = options;

  // Resolved from `rotation_members.calling_id`, not `eligibility_source`/
  // `eligibility_calling_names` -- the real, current membership of a
  // generic rotation (chorister, organist, and any future non-fixed
  // person_role element) is whatever's actually in `rotation_members`,
  // maintained directly by the Add/Remove/Sync controls on /rotations and
  // the same list `resolveRotationMemberIds` (rotation-assignment.ts)
  // already reads to assign a real person when a rotation is applied or
  // pushed. `eligibility_source` only ever drives the optional "Sync from
  // callings" button that recomputes `rotation_members` from a live
  // calling-based rule -- it was never a second, independent source of
  // eligibility on its own. Recomputing from it here (as this used to)
  // meant a chorister/organist dropdown that silently fell back to every
  // active person the moment a rotation's membership was added by hand
  // (the normal way, since "manual" rotations are never auto-synced) --
  // the rotation's own real membership was sitting right there in
  // `rotation_members`, just never consulted. Resolved exactly the same
  // way eligibleCallingsByColumn already does for the /rotations grid, so
  // the two can't show different eligible people for the same role again.
  const remaining = elementKeys.filter((k) => !fixedKeys.includes(k));
  if (remaining.length > 0) {
    const { data: rotationRows, error } = await supabase
      .from("rotations")
      .select("element_key, rotation_members(calling_id, callings(current_holder_id, active))")
      .eq("meeting_type_id", meetingTypeId)
      .in("element_key", remaining);
    if (error) throw new Error("Could not load the role rotations.");

    const membersByKey = new Map(
      (
        (rotationRows ?? []) as {
          element_key: string;
          rotation_members:
            | { calling_id: string | null; callings: { current_holder_id: string | null; active: boolean }[] | { current_holder_id: string | null; active: boolean } | null }[]
            | null;
        }[]
      ).map((r) => [r.element_key, r.rotation_members ?? []])
    );

    const remainingResults = await Promise.all(
      remaining.map(async (key) => {
        const members = membersByKey.get(key);
        if (!members) return [key, null] as const;
        const ids = Array.from(
          new Set(
            members
              .map((m) => {
                const calling = Array.isArray(m.callings) ? m.callings[0] : m.callings;
                return calling?.active ? calling.current_holder_id : null;
              })
              .filter((id): id is string => Boolean(id))
          )
        );
        return [key, await personOptionsByIds(supabase, ids)] as const;
      })
    );
    for (const [key, options] of remainingResults) result[key] = options;
  }

  return result;
}

export async function personOptionsByIds(
  supabase: SupabaseClient,
  ids: string[]
): Promise<PersonOption[]> {
  if (ids.length === 0) return [];
  const { data } = await supabase.from("people").select("id, name").in("id", ids).order("name");
  return (data ?? []) as PersonOption[];
}
