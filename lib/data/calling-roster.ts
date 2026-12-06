import type { SupabaseClient } from "@supabase/supabase-js";

export interface CallingListItem {
  id: string;
  name: string;
  title_prefix: string | null;
  current_holder_name: string | null;
  active: boolean;
}

export interface CallingDetail extends CallingListItem {
  current_holder_id: string | null;
}

export function personName(relation: unknown): string | null {
  const person = Array.isArray(relation) ? relation[0] : relation;
  return (person as { name?: string } | null | undefined)?.name ?? null;
}

const rosterColumns = "id, name, title_prefix, active, people:current_holder_id(name)";

export async function readCallingRoster(supabase: SupabaseClient): Promise<CallingListItem[]> {
  const { data, error } = await supabase.from("callings").select(rosterColumns).order("sort_order");
  if (error) throw new Error("Could not load callings.");
  return data.map(({ people, ...calling }) => ({ ...calling, current_holder_name: personName(people) }));
}

export async function readCalling(supabase: SupabaseClient, id: string): Promise<CallingDetail | null> {
  const { data, error } = await supabase.from("callings")
    .select(`${rosterColumns}, current_holder_id`).eq("id", id).maybeSingle();
  if (error) throw new Error("Could not load this calling.");
  if (!data) return null;
  const { people, ...calling } = data;
  return { ...calling, current_holder_name: personName(people) };
}
