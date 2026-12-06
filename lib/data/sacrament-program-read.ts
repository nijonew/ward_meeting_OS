import type { SupabaseClient } from "@supabase/supabase-js";
import type { ProgramItemRow } from "./sacrament-program-shared";

export async function readSacramentProgramItems(supabase: SupabaseClient, meetingId: string): Promise<ProgramItemRow[]> {
  const { data, error } = await supabase
    .from("sacrament_program_items")
    .select("id, item_key, sort_order")
    .eq("meeting_id", meetingId)
    .order("sort_order", { ascending: true }).order("id", { ascending: true });

  if (error || !data) return [];
  return data.map((row) => ({ id: row.id, itemKey: row.item_key, sortOrder: row.sort_order }));
}
