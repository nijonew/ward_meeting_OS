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
  /** A write-in name, where the role is filled by someone who isn't a
   *  person record: sacrament_assignments since migration 064
   *  (Chorister/Organist's guest option), bishopric_assignments since 148,
   *  which extended write-ins to prayers on the other three meeting types.
   *  Set only when assigned_to_id is null -- never both. */
  guest_name?: string | null;
}
