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

  const remaining = elementKeys.filter((k) => !fixedKeys.includes(k));
  if (remaining.length > 0) {
    const { data: rotationRows } = await supabase
      .from("rotations")
      .select("element_key, eligibility_source, eligibility_calling_names")
      .eq("meeting_type_id", meetingTypeId)
      .in("element_key", remaining);
    const byKey = new Map(
      (
        (rotationRows ?? []) as {
          element_key: string;
          eligibility_source: "standing_attendees" | "calling_names" | "manual";
          eligibility_calling_names: string[] | null;
        }[]
      ).map((r) => [r.element_key, r])
    );

    const remainingResults = await Promise.all(
      remaining.map(async (key) => {
        const rotation = byKey.get(key);
        if (!rotation || rotation.eligibility_source === "manual") return [key, null] as const;
        const ids = await computeEligiblePersonIds(supabase, rotation.eligibility_source, rotation.eligibility_calling_names, meetingTypeId);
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
