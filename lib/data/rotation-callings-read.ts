import type { SupabaseClient } from "@supabase/supabase-js";
import type { CallingOption } from "./callings";

export async function readCallingsForMeetingType(supabase: SupabaseClient, meetingTypeId: string): Promise<CallingOption[]> {
  const { data, error } = await supabase
    .from("meeting_type_members")
    .select("callings!inner(id, name, title_prefix, active)")
    .eq("meeting_type_id", meetingTypeId)
    .eq("callings.active", true);

  if (error) throw new Error("Could not load meeting callings.");

  const seen = new Set<string>();
  const result: CallingOption[] = [];
  for (const row of (data ?? []) as unknown[]) {
    const r = row as { callings: CallingOption[] | CallingOption | null };
    const calling = Array.isArray(r.callings) ? r.callings[0] : r.callings;
    if (!calling || seen.has(calling.id)) continue;
    seen.add(calling.id);
    result.push(calling);
  }
  return result.sort((a, b) => a.name.localeCompare(b.name));
}
