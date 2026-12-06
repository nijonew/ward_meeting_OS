import type { MeetingTypeSlug } from "@/lib/types";

// Presiding is deliberately not a column -- it always defaults to the
// Bishop (see applyFixedSacramentRoles) and was never meant to be
// picked from a dropdown, per the user's own call (2026-09-06).
const GRID_COLUMN_KEYS_BY_TYPE: Record<MeetingTypeSlug, { key: string; label: string }[]> = {
  "sacrament-meeting": [
    { key: "conducting", label: "Conducting" },
    { key: "chorister", label: "Chorister" },
    { key: "organist", label: "Organist" },
  ],
  // Meeting order, not alphabetical (2026-10-25, the user's own
  // request): Opening Prayer first, then Spiritual Thought and
  // Handbook Training where that type actually has them, Closing
  // Prayer always last -- matches the real order these happen in the
  // meeting itself. Also the one canonical ordering `gridColumnsFor`
  // (below) hands back to app/rotations/page.tsx for sorting the
  // Rotation Order cards the same way.
  "bishopric-meeting": [
    { key: "opening_prayer", label: "Opening Prayer" },
    { key: "spiritual_thought", label: "Spiritual Thought" },
    { key: "handbook_training", label: "Handbook Training" },
    { key: "closing_prayer", label: "Closing Prayer" },
  ],
  "ward-council": [
    { key: "opening_prayer", label: "Opening Prayer" },
    { key: "spiritual_thought", label: "Spiritual Thought" },
    { key: "closing_prayer", label: "Closing Prayer" },
  ],
  "youth-council": [
    { key: "opening_prayer", label: "Opening Prayer" },
    { key: "spiritual_thought", label: "Spiritual Thought" },
    { key: "closing_prayer", label: "Closing Prayer" },
  ],
};

export function gridTableFor(meetingTypeSlug: MeetingTypeSlug): "sacrament_assignments" | "bishopric_assignments" {
  return meetingTypeSlug === "sacrament-meeting" ? "sacrament_assignments" : "bishopric_assignments";
}

/** Just the keys/labels (no eligibility lookup) -- for saving a grid
 *  row, which only needs to know which form fields to read. */
export function gridColumnsFor(meetingTypeSlug: MeetingTypeSlug): { key: string; label: string }[] {
  return GRID_COLUMN_KEYS_BY_TYPE[meetingTypeSlug] ?? [];
}
