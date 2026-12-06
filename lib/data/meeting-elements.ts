export interface MeetingElement {
  id: string;
  key: string;
  label: string;
  resolution_kind: string;
  repeatable: boolean;
  max_slots: number | null;
}

export interface TemplateElementRow {
  id: string; // meeting_templates row id
  element_id: string;
  key: string;
  label: string;
  resolution_kind: string;
  repeatable: boolean;
  max_slots: number | null;
  sort_order: number;
  slot_count: number | null;
}

export interface MeetingWithType {
  id: string;
  date: string;
  meetingTypeId: string;
  meetingTypeName: string;
}

export interface RoleAssignmentValue {
  assigned_to_id: string | null;
  /** Only ever populated for sacrament_assignments (Chorister/Organist's
   *  guest option, migration 064) -- bishopric_assignments has no such
   *  column, since none of its roles ever need a guest. */
  guest_name?: string | null;
}
