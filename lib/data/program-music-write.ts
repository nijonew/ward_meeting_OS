import type { SupabaseClient } from "@supabase/supabase-js";

export type ProgramMusicType = "musical_number" | "intermediate_hymn";

export interface ProgramMusicFields {
  hymnNumber: string | null;
  pieceName: string | null;
  performer: string | null;
  accompanistId: string | null;
}

export async function writeProgramMusic(
  supabase: SupabaseClient,
  meetingId: string,
  userId: string,
  type: ProgramMusicType,
  slot: string,
  fields: ProgramMusicFields,
) {
  const { data, error } = await supabase.from("sacrament_music").select("id")
    .eq("meeting_id", meetingId).eq("slot", slot).limit(1);
  if (error) return { error: error.message };

  const payload = {
    hymn_number: fields.hymnNumber,
    piece_name: fields.pieceName,
    ...(type === "musical_number" && { group_name: fields.performer, accompanist_id: fields.accompanistId }),
  };
  const existing = data[0];
  const result = existing
    ? await supabase.from("sacrament_music").update(payload)
      .eq("id", existing.id).eq("meeting_id", meetingId).eq("slot", slot)
    : await supabase.from("sacrament_music").insert({
      meeting_id: meetingId, type, slot, status: "published", submitted_by: userId, ...payload,
    });

  return result.error ? { error: result.error.message } : { success: true };
}
