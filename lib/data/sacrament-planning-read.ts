import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlanningInfo, AssignmentRow, SpeakerRow, SacramentPlanningData } from "./sacrament-planning";

function relationName(rel: unknown): string | null {
  if (Array.isArray(rel)) {
    return (rel[0] as { name?: string } | undefined)?.name ?? null;
  }
  return (rel as { name?: string } | null)?.name ?? null;
}

export async function readSacramentPlanningData(supabase: SupabaseClient, meetingId: string): Promise<SacramentPlanningData> {

  const [planningRes, assignmentsRes, adultsRes, youthRes, musicRes, rabnm] = await Promise.all([
    supabase
      .from("sacrament_planning")
      .select("special_format, ward_business, stake_business, has_stake_business, recognitions, hidden_notes, ready_for_public")
      .eq("meeting_id", meetingId)
      .maybeSingle(),
    supabase
      .from("sacrament_assignments")
      .select("role, assigned_to_id")
      .eq("meeting_id", meetingId),
    supabase
      .from("sacrament_speakers_adults")
      .select("slot, speaker_id, guest_speaker_name, topic, duration, confirmed")
      .eq("meeting_id", meetingId),
    supabase
      .from("sacrament_speakers_youth")
      .select("slot, speaker_id, guest_speaker_name, topic, duration, confirmed")
      .eq("meeting_id", meetingId),
    supabase
      .from("sacrament_music")
      .select(
        "id, type, slot, hymn_number, piece_name, status, group_name, accompanist_id, individual:individual_id(name), accompanist:accompanist_id(name)"
      )
      .eq("meeting_id", meetingId),
    readSacramentRabnm(supabase, meetingId),
  ]);

  return {
    planning: (planningRes.data as PlanningInfo | null) ?? null,
    assignments: (assignmentsRes.data as AssignmentRow[] | null) ?? [],
    speakersAdults: (adultsRes.data as SpeakerRow[] | null) ?? [],
    speakersYouth: (youthRes.data as SpeakerRow[] | null) ?? [],
    music: ((musicRes.data ?? []) as unknown[]).map((row) => {
      const r = row as {
        id: string;
        type: string;
        slot: string | null;
        hymn_number: string | null;
        piece_name: string | null;
        status: string;
        group_name: string | null;
        accompanist_id: string | null;
        individual: unknown;
        accompanist: unknown;
      };
      return {
        id: r.id,
        type: r.type,
        slot: r.slot,
        hymn_number: r.hymn_number,
        piece_name: r.piece_name,
        individual_name: relationName(r.individual),
        group_name: r.group_name,
        accompanist_id: r.accompanist_id,
        accompanist_name: relationName(r.accompanist),
        status: r.status,
      };
    }),
    rabnm,
  };
}

export async function readSacramentRabnm(supabase: SupabaseClient, meetingId: string): Promise<SacramentPlanningData["rabnm"]> {
  const rabnmRes = await supabase
    .from("sacrament_rabnm")
    .select(
      "id, type, detail, event_date, baby_name, calling_planning_id, rabnm_planning_id, callings(name), sacrament_rabnm_people(people(id, name))"
    )
    .eq("meeting_id", meetingId)
    .order("sort_order", { ascending: true }).order("id");
  if (rabnmRes.error) throw new Error("Could not load Ward Business.");
  return ((rabnmRes.data ?? []) as unknown[]).map((row) => {
    const r = row as {
      id: string;
      type: string;
      detail: string | null;
      event_date: string | null;
      baby_name: string | null;
      calling_planning_id: string | null;
      rabnm_planning_id: string | null;
      callings: unknown;
      sacrament_rabnm_people: { people: { id?: string; name?: string } | null }[] | null;
    };
    return {
      id: r.id,
      type: r.type,
      calling_name: relationName(r.callings),
      detail: r.detail,
      event_date: r.event_date,
      baby_name: r.baby_name,
      calling_planning_id: r.calling_planning_id,
      rabnm_planning_id: r.rabnm_planning_id,
      people: (r.sacrament_rabnm_people ?? [])
        .map((p) => (p.people?.id && p.people?.name ? { id: p.people.id, name: p.people.name } : null))
        .filter((p): p is { id: string; name: string } => Boolean(p)),
    };
  });
}
