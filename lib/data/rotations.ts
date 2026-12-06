import { createClient } from "@/lib/supabase/server";
import type { MeetingTypeSlug } from "@/lib/types";
import type { PersonOption } from "@/lib/data/people";
import type { GridColumn, GridRow, PushFixedRolesResult, PushRotationResult, RotationRow } from "./rotation-workspace";
import {
  applyMeetingRotations, pushFixedRolesWithClient, pushRotationWithClient, readAllRotations, readAssignmentGrid,
  readEligiblePeopleForElement, readMeetingAttendees, readMeetingElementEligibility, syncRotationMembershipWithClient,
} from "./rotation-workspace";

export * from "./rotation-workspace";

export async function getAllRotations(): Promise<RotationRow[]> {
  return readAllRotations(await createClient());
}

export async function syncRotationMembership(rotationId: string): Promise<{ error?: string }> {
  return syncRotationMembershipWithClient(await createClient(), rotationId);
}

export async function pushRotationToUpcomingMeetings(
  rotationId: string,
  fromDateISO: string
): Promise<PushRotationResult | { error: string }> {
  return pushRotationWithClient(await createClient(), rotationId, fromDateISO);
}

export async function pushFixedSacramentRolesToUpcomingMeetings(
  fromDateISO: string
): Promise<PushFixedRolesResult | { error: string }> {
  return pushFixedRolesWithClient(await createClient(), fromDateISO);
}

export async function getAssignmentGrid(
  meetingTypeSlug: MeetingTypeSlug,
  throughDateISO: string
): Promise<{ columns: GridColumn[]; rows: GridRow[] }> {
  return readAssignmentGrid(await createClient(), meetingTypeSlug, throughDateISO);
}

export async function getEligiblePeopleForElement(
  meetingTypeSlug: MeetingTypeSlug,
  meetingTypeId: string,
  elementKey: string
): Promise<PersonOption[] | null> {
  return readEligiblePeopleForElement(await createClient(), meetingTypeSlug, meetingTypeId, elementKey);
}

export async function getEligiblePeopleByElementKey(
  meetingTypeSlug: MeetingTypeSlug,
  meetingTypeId: string,
  elementKeys: string[]
): Promise<Record<string, PersonOption[] | null>> {
  return readMeetingElementEligibility(await createClient(), meetingTypeSlug, meetingTypeId, elementKeys);
}

export async function applyRotationsToNewMeeting(meetingId: string, meetingTypeId: string, meetingTypeSlug: string): Promise<void> {
  return applyMeetingRotations(await createClient(), meetingId, meetingTypeId, meetingTypeSlug);
}

export async function getMeetingAttendeePeople(meetingTypeId: string): Promise<PersonOption[]> {
  return readMeetingAttendees(await createClient(), meetingTypeId);
}
