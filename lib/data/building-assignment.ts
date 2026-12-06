export interface BuildingAssignmentMember {
  id: string;
  assignment_name: string;
  sort_order: number;
}

export interface BuildingAssignmentReminder {
  thisMonth: string | null;
  nextMonth: string | null;
}
