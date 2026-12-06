import type { SupabaseClient } from "@supabase/supabase-js";
import { allProgramItemOptions } from "./sacrament-program-shared";

const allowedItemKeys = new Set(allProgramItemOptions().map(({ key }) => key));

export async function appendProgramItem(supabase: SupabaseClient, meetingId: string, itemKey: string) {
  if (!allowedItemKeys.has(itemKey)) return { error: "Choose a valid program item." };

  const { data, error } = await supabase.from("sacrament_program_items").select("item_key, sort_order")
    .eq("meeting_id", meetingId).order("sort_order", { ascending: false });
  if (error) return { error: "Could not load the teaching program." };

  const key = itemKey === "intermediate_hymn"
    ? `intermediate_hymn_${data.reduce((highest, row) => {
      const number = /^intermediate_hymn_(\d+)$/.exec(row.item_key)?.[1];
      return number ? Math.max(highest, Number(number)) : highest;
    }, 0) + 1}`
    : itemKey;
  const result = await supabase.from("sacrament_program_items")
    .insert({ meeting_id: meetingId, item_key: key, sort_order: (data[0]?.sort_order ?? 0) + 10 });

  if (result.error?.code === "23505") return { error: "The program changed. Reload it and try again." };
  return result.error ? { error: "Could not add the program item." } : { success: true };
}
