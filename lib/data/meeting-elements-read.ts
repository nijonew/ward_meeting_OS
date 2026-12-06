import type { SupabaseClient } from "@supabase/supabase-js";
import type { TemplateElementRow, MeetingWithType, RoleAssignmentValue } from "./meeting-elements";

function mapTemplateRow(row: {
  id: string;
  element_id: string;
  sort_order: number;
  slot_count: number | null;
  meeting_elements: unknown;
}): TemplateElementRow {
  const el = row.meeting_elements as unknown as {
    key: string;
    label: string;
    resolution_kind: string;
    repeatable: boolean;
    max_slots: number | null;
  };
  return {
    id: row.id,
    element_id: row.element_id,
    sort_order: row.sort_order,
    slot_count: row.slot_count,
    key: el.key,
    label: el.label,
    resolution_kind: el.resolution_kind,
    repeatable: el.repeatable,
    max_slots: el.max_slots,
  };
}

export async function readMeetingWithType(supabase: SupabaseClient, meetingId: string): Promise<MeetingWithType | null> {
  const { data } = await supabase
    .from("meetings")
    .select("id, date, meeting_type_id, meeting_types(name)")
    .eq("id", meetingId)
    .single();

  if (!data) return null;

  const meetingType = data.meeting_types as unknown as { name: string } | null;

  return {
    id: data.id,
    date: data.date,
    meetingTypeId: data.meeting_type_id,
    meetingTypeName: meetingType?.name ?? "Meeting",
  };
}

export async function readTemplateElements(supabase: SupabaseClient, meetingTypeId: string, formatKey: string | null = null): Promise<TemplateElementRow[]> {
  let query = supabase
    .from("meeting_templates")
    .select(
      "id, element_id, sort_order, slot_count, meeting_elements(key, label, resolution_kind, repeatable, max_slots)"
    )
    .eq("meeting_type_id", meetingTypeId);
  query = formatKey ? query.eq("format_key", formatKey) : query.is("format_key", null);

  const { data } = await query.order("sort_order", { ascending: true });
  return (data ?? []).map(mapTemplateRow);
}

export async function readPlannedElements(supabase: SupabaseClient, meetingId: string): Promise<TemplateElementRow[]> {
  const { data } = await supabase
    .from("meeting_planned_elements")
    .select(
      "id, element_id, sort_order, slot_count, meeting_elements(key, label, resolution_kind, repeatable, max_slots)"
    )
    .eq("meeting_id", meetingId)
    .order("sort_order", { ascending: true });

  return (data ?? []).map(mapTemplateRow);
}

export async function readRoleAssignments(
  supabase: SupabaseClient,
  meetingId: string,
  table: "sacrament_assignments" | "bishopric_assignments"
): Promise<Record<string, RoleAssignmentValue>> {
  const columns = table === "sacrament_assignments" ? "role, assigned_to_id, guest_name" : "role, assigned_to_id";

  const { data } = await supabase.from(table).select(columns).eq("meeting_id", meetingId);

  const result: Record<string, RoleAssignmentValue> = {};
  for (const row of (data ?? []) as unknown as { role: string; assigned_to_id: string | null; guest_name?: string | null }[]) {
    result[row.role] = { assigned_to_id: row.assigned_to_id, guest_name: row.guest_name ?? null };
  }
  return result;
}
