import type { SupabaseClient } from "@supabase/supabase-js";

export async function readNextAgendaSortOrder(supabase: SupabaseClient, meetingId: string): Promise<number | null> {
  const { data, error } = await supabase.from("agenda_items").select("sort_order")
    .eq("meeting_id", meetingId).order("sort_order", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
  return error ? null : (data?.sort_order ?? 0) + 10;
}
