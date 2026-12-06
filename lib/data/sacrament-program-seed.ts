import type { SupabaseClient } from "@supabase/supabase-js";

export async function seedSacramentProgramItems(supabase: SupabaseClient, meetingId: string, formatKey: string): Promise<void> {
  const { data: existing } = await supabase
    .from("sacrament_program_items")
    .select("id")
    .eq("meeting_id", meetingId)
    .limit(1);
  if (existing && existing.length > 0) return;

  const { data: template } = await supabase
    .from("sacrament_program_templates")
    .select("item_key, sort_order")
    .eq("format_key", formatKey)
    .order("sort_order", { ascending: true });
  if (!template || template.length === 0) return;

  const { error } = await supabase.from("sacrament_program_items").insert(
    template.map((row) => ({ meeting_id: meetingId, item_key: row.item_key, sort_order: row.sort_order }))
  );
  if (error) {
    console.error(`seedSacramentProgramItemsForMeeting: meeting ${meetingId} failed:`, error.message);
  }
}
