import { createClient } from "@/lib/supabase/server";
import type { Feature } from "@/lib/supabase/session-user";
import { readVisibleMeetingTypesForUser } from "./meeting-type-permissions";

export { attendsCollaborativeMeeting } from "./meeting-type-permissions";

export async function getVisibleMeetingTypesForUser(userId: string, features?: Set<Feature>, personId?: string | null) {
  return readVisibleMeetingTypesForUser(await createClient(), userId, features, personId);
}
