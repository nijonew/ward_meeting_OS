"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import { writeAgendaGrid } from "@/lib/data/agenda-grid-write";
import { lookupHymnTitles } from "@/lib/data/hymnal";
import { getMeetingById } from "@/lib/data/meetings";
import { meetingFeature } from "@/lib/data/meeting-features";

type RoleTable = "sacrament_assignments" | "bishopric_assignments";
type SaveGridActionResult = { error?: string; success?: boolean };

export async function saveAgendaGrid(
  meetingId: string,
  roleTable: RoleTable,
  _prevState: unknown,
  formData: FormData
): Promise<SaveGridActionResult> {
  const { user, profile } = await getSessionUser();
  if (!user) return { error: "You must be signed in." };
  // Same gate the planning page itself enforces -- re-checked here
  // rather than trusting the UI, matching every other feature-gated
  // action in this app. `roleTable` alone can't tell apart Bishopric
  // Meeting/Ward Council/Youth Council (all three share
  // "bishopric_assignments"), so the meeting's own real type is looked
  // up fresh rather than guessed from it (2026-10-04, replacing a
  // single blanket "bishopric" check).
  const meeting = await getMeetingById(meetingId);
  if (!meeting) return { error: "Could not load this meeting." };
  if (!hasFeature(profile, meetingFeature(meeting.meetingType, "planning"))) return { error: "Not authorized." };

  const supabase = await createClient();

  const expectedTable = meeting.meetingType === "sacrament-meeting" ? "sacrament_assignments" : "bishopric_assignments";
  if (roleTable !== expectedTable || meeting.stage === "archived") return { error: "You can’t edit this agenda." };
  const result = await writeAgendaGrid(supabase, meetingId, expectedTable, user.id, formData, lookupHymnTitles);
  if (result.error) return result;
  revalidatePath(`/meetings/${meetingId}/planning`);
  return { success: true };
}
