import type { SupabaseClient } from "@supabase/supabase-js";

export async function writeProgramSpeaker(
  supabase: SupabaseClient,
  meetingId: string,
  table: "sacrament_speakers_adults" | "sacrament_speakers_youth",
  slot: string,
  personId: string | null,
  guestName: string | null,
) {
  const { data, error } = await supabase.from(table).select("id")
    .eq("meeting_id", meetingId).eq("slot", slot).limit(1);
  if (error) return { error: error.message };

  const speaker = {
    speaker_id: personId,
    guest_speaker_name: personId ? null : guestName,
    confirmed: Boolean(personId || guestName),
  };
  const existing = data[0];
  const result = existing
    ? await supabase.from(table).update(speaker)
      .eq("id", existing.id).eq("meeting_id", meetingId).eq("slot", slot)
    : await supabase.from(table).insert({ meeting_id: meetingId, slot, ...speaker });
  return result.error ? { error: result.error.message } : { success: true };
}
