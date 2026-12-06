import { createClient } from "@/lib/supabase/server";
import { readTitlePrefixesForAssignments } from "./person-display-data";
import type { MeetingTypeSlug } from "@/lib/types";

export { formatTitleLastName, formatTitleFullName } from "./person-display-data";

export async function getTitlePrefixesForAssignments(
  meetingTypeSlug: MeetingTypeSlug,
  pairs: { elementKey: string; personId: string }[],
  sacramentOnly = false,
) {
  if (pairs.length === 0) return new Map<string, string>();
  return readTitlePrefixesForAssignments(await createClient(), meetingTypeSlug, pairs, sacramentOnly);
}
