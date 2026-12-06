import { MEETING_TYPE_LABELS, type MeetingTypeSlug } from "@/lib/types";

export function isRotationMeetingType(value: unknown): value is MeetingTypeSlug {
  return typeof value === "string" && Object.hasOwn(MEETING_TYPE_LABELS, value);
}

export function isRotationDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function rotationSearch(search: Record<string, unknown>) {
  return {
    type: isRotationMeetingType(search.type) ? search.type : undefined,
    through: isRotationDate(search.through) ? search.through : undefined,
  };
}

export type RotationGridEdit = {
  meeting_id: string;
  role: string;
  calling_id: string | null;
  expected_person_id: string | null;
};

export type RotationCommand =
  | { action: "save"; type: MeetingTypeSlug; edits: RotationGridEdit[] }
  | { action: "push"; rotationId: string; date: string }
  | { action: "fixed"; date: string }
  | { action: "sync"; rotationId: string }
  | { action: "add"; rotationId: string; callingId: string }
  | { action: "remove"; rotationId: string; memberId: string }
  | { action: "reorder"; rotationId: string; ids: string[] };

export type RotationResult = {
  error?: string;
  filled?: number;
  overwritten?: number;
  clearedVacant?: number;
  skippedVacant?: number;
  skippedAmbiguous?: number;
};
