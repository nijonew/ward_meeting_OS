import type { SupabaseClient } from "@supabase/supabase-js";
import type { ElementNoteValue } from "./meeting-element-notes";

export async function readElementNotes(supabase: SupabaseClient, meetingId: string): Promise<Record<string, ElementNoteValue>> {
  const { data } = await supabase
    .from("meeting_element_notes")
    .select("element_key, text_value, person:person_id(id, name)")
    .eq("meeting_id", meetingId);

  const result: Record<string, ElementNoteValue> = {};
  for (const row of (data ?? []) as unknown[]) {
    const r = row as {
      element_key: string;
      text_value: string | null;
      person: { id?: string; name?: string }[] | { id?: string; name?: string } | null;
    };
    const person = Array.isArray(r.person) ? r.person[0] : r.person;
    result[r.element_key] = {
      person_id: person?.id ?? null,
      person_name: person?.name ?? null,
      text_value: r.text_value,
    };
  }
  return result;
}
