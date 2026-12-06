import type { SupabaseClient } from "@supabase/supabase-js";
import type { VisitingAuthorityRow } from "./visiting-authorities";

export async function readVisitingAuthorities(supabase: SupabaseClient, meetingId: string): Promise<VisitingAuthorityRow[]> {
  const { data, error } = await supabase
    .from("sacrament_visiting_authorities")
    .select("id, person_id, guest_name, person:person_id(name)")
    .eq("meeting_id", meetingId)
    .order("sort_order", { ascending: true }).order("id");
  if (error) throw new Error("Could not load visiting authorities.");

  return ((data ?? []) as unknown as {
    id: string;
    person_id: string | null;
    guest_name: string | null;
    person: { name: string } | { name: string }[] | null;
  }[]).map((row) => {
    const person = Array.isArray(row.person) ? row.person[0] : row.person;
    return {
      id: row.id,
      personId: row.person_id ?? "",
      guestName: row.guest_name ?? "",
      displayName: person?.name ?? row.guest_name ?? "",
    };
  });
}
