import type { SupabaseClient } from "@supabase/supabase-js";
import type { MeetingTypeSlug } from "@/lib/types";
import { seedSacramentProgramItems } from "./sacrament-program-seed";
import { assignNewMeetingRotations } from "./rotation-assignment";

export async function findOrCreateMeeting(supabase: SupabaseClient, date: string, slug: MeetingTypeSlug): Promise<string | null> {
  const lookup = () => supabase.from("meetings")
    .select("id, meeting_types!inner(slug)")
    .eq("date", date).eq("meeting_types.slug", slug).maybeSingle();
  const { data: existing, error: lookupError } = await lookup();
  if (lookupError) return null;
  if (existing) return existing.id;

  const { data: type } = await supabase.from("meeting_types").select("id").eq("slug", slug).single();
  if (!type) return null;
  const { data: created, error } = await supabase.from("meetings")
    .insert({ meeting_type_id: type.id, date, stage: "template" }).select("id").single();

  if (error?.code === "23505") {
    const { data: winner } = await lookup();
    return winner?.id ?? null;
  }
  if (error || !created) return null;

  await Promise.all([
    assignNewMeetingRotations(supabase, created.id, type.id, slug),
    seedMeetingElements(supabase, created.id, type.id, slug === "sacrament-meeting" ? "standard" : null),
  ]);
  return created.id;
}

export async function seedMeetingElements(
  supabase: SupabaseClient,
  meetingId: string,
  meetingTypeId: string,
  formatKey: string | null = null
): Promise<void> {
  let query = supabase
    .from("meeting_templates")
    .select("element_id, sort_order, slot_count")
    .eq("meeting_type_id", meetingTypeId);
  query = formatKey ? query.eq("format_key", formatKey) : query.is("format_key", null);

  const { data } = await query;
  if (!data || data.length === 0) return;

  const { error } = await supabase.from("meeting_planned_elements").insert(
    data.map((row) => ({
      meeting_id: meetingId,
      element_id: row.element_id,
      sort_order: row.sort_order,
      slot_count: row.slot_count,
    }))
  );

  if (error) {
    console.error(`seedPlannedElementsForMeeting: meeting ${meetingId} failed:`, error.message);
  }
}


export async function initializePlannedMeeting(
  supabase: SupabaseClient,
  meetingId: string,
  typeId: string,
  slug: string,
  format = "standard",
) {
  const isSacrament = slug === "sacrament-meeting";
  await Promise.all([
    assignNewMeetingRotations(supabase, meetingId, typeId, slug),
    seedMeetingElements(supabase, meetingId, typeId, isSacrament ? format : null),
    isSacrament && supabase.from("sacrament_planning").insert({ meeting_id: meetingId, special_format: format }),
    isSacrament && seedSacramentProgramItems(supabase, meetingId, format),
  ]);
}
