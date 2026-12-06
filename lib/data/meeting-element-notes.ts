import { readElementNotes } from "./meeting-element-notes-read";
import { createClient } from "@/lib/supabase/server";

export interface ElementNoteValue {
  person_id: string | null;
  person_name: string | null;
  text_value: string | null;
}

/**
 * free_text / person_and_text element values for a meeting, keyed by
 * element key. Covers any element without a more specific existing home
 * (see migration 015). ward_business/stake_business are NOT read here --
 * those still live in sacrament_planning via the existing Meeting Info
 * form, to avoid two disconnected copies of the same field.
 */
export async function getElementNotes(meetingId: string): Promise<Record<string, ElementNoteValue>> {
  return readElementNotes(await createClient(), meetingId);
}