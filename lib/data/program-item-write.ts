import type { SupabaseClient } from "@supabase/supabase-js";
import { allProgramItemOptions } from "./sacrament-program-shared";

const allowedItemKeys = new Set(allProgramItemOptions().map(({ key }) => key));

type Edit =
  | { operation: "append"; itemKey: string }
  | { operation: "remove"; itemId: string }
  | { operation: "reorder"; expectedOrder: string[]; newOrder: string[] };

export async function editProgramItems(supabase: SupabaseClient, meetingId: string, edit: Edit) {
  if (edit.operation === "append" && !allowedItemKeys.has(edit.itemKey)) {
    return { error: "Choose a valid program item." };
  }
  const { error } = await supabase.rpc("edit_sacrament_program", {
    p_meeting_id: meetingId,
    p_operation: edit.operation,
    ...(edit.operation === "append" && { p_item_key: edit.itemKey }),
    ...(edit.operation === "remove" && { p_item_id: edit.itemId }),
    ...(edit.operation === "reorder" && { p_expected_order: edit.expectedOrder, p_new_order: edit.newOrder }),
  });

  if (!error) return { success: true };
  if (error.code === "23505" || error.code === "40001" || error.code === "P0002") {
    return { error: "The teaching program changed. Reload it and try again." };
  }
  return { error: "Could not save the teaching program." };
}

export function appendProgramItem(supabase: SupabaseClient, meetingId: string, itemKey: string) {
  return editProgramItems(supabase, meetingId, { operation: "append", itemKey });
}
