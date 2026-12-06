import type { SupabaseClient } from "@supabase/supabase-js";
import type { PersonOption } from "./people";

export async function readActivePeople(supabase: SupabaseClient): Promise<PersonOption[]> {
  const { data, error } = await supabase
    .from("people")
    .select("id, name")
    .eq("active", true)
    .is("archived_at", null)
    .order("name");

  return error || !data ? [] : data;
}
