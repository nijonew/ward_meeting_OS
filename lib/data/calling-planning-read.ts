import type { SupabaseClient } from "@supabase/supabase-js";
import { personName } from "./calling-roster";
import type { CallingOption, CallingPlanningRow } from "./calling-planning-shared";
import type { SelectOption } from "./select-options";

export async function readCallingOptions(supabase: SupabaseClient): Promise<CallingOption[]> {
  const { data, error } = await supabase
    .from("callings")
    .select("id, name, title_prefix, active, current_holder_id, people:current_holder_id(name)")
    .order("sort_order");

  if (error) throw new Error("Could not load calling planning.");
  return data.map((c) => ({
    id: c.id,
    name: c.name,
    title_prefix: c.title_prefix,
    current_holder_name: personName(c.people),
    current_holder_id: c.current_holder_id,
    active: c.active,
  }));
}

export async function readOpenCallingIds(supabase: SupabaseClient, callingIds: string[]): Promise<string[]> {
  if (callingIds.length === 0) return [];
  const { data, error } = await supabase
    .from("calling_planning")
    .select("calling_id")
    .in("calling_id", callingIds)
    .is("announced_meeting_id", null);
  if (error) throw new Error("Could not check open calling changes.");
  return [...new Set((data ?? []).map((r) => r.calling_id as string))];
}

export async function readCallingPlanningRows(supabase: SupabaseClient, callingId?: string, meetingId?: string): Promise<CallingPlanningRow[]> {
  let query = supabase
    .from("calling_planning")
    .select(
      "id, calling_id, date_initiated, candidate_person_ids, calling_status, date_set_apart, release_person_id, release_status, notes, announced_meeting_id, created_at, callings(name, title_prefix)"
    )
    .order("created_at", { ascending: false });

  if (callingId) {
    query = query.eq("calling_id", callingId);
  }

  if (meetingId) query = query.or(`announced_meeting_id.is.null,announced_meeting_id.eq.${meetingId}`);

  const { data, error } = await query;
  if (error) throw new Error("Could not load calling planning.");

  return (data as unknown[]).map((row) => {
    const r = row as {
      id: string;
      calling_id: string;
      date_initiated: string | null;
      candidate_person_ids: string[] | null;
      calling_status: string;
      date_set_apart: string | null;
      release_person_id: string | null;
      release_status: string;
      notes: string | null;
      announced_meeting_id: string | null;
      created_at: string;
      callings: { name?: string; title_prefix?: string | null } | { name?: string; title_prefix?: string | null }[] | null;
    };
    const calling = Array.isArray(r.callings) ? r.callings[0] : r.callings;

    return {
      id: r.id,
      calling_id: r.calling_id,
      calling_name: calling?.name ?? "(unknown calling)",
      calling_title_prefix: calling?.title_prefix ?? null,
      date_initiated: r.date_initiated,
      candidate_person_ids: r.candidate_person_ids ?? [],
      calling_status: r.calling_status,
      date_set_apart: r.date_set_apart,
      release_person_id: r.release_person_id,
      release_status: r.release_status,
      notes: r.notes,
      announced_meeting_id: r.announced_meeting_id,
      created_at: r.created_at,
    };
  });
}

export async function readCallingStatusOptions(supabase: SupabaseClient, field: string, fallback: SelectOption[]) {
  const { data, error } = await supabase.from("admin_select_options").select("value, label")
    .eq("field_key", field).order("sort_order");
  if (error) throw new Error("Could not load calling status options.");
  return data.length ? data : fallback;
}
