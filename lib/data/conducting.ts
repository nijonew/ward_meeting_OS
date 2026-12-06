import { createClient } from "@/lib/supabase/server";
import { readConductingRows } from "./conducting-read";
import { getWardName } from "./ward-settings";
import { getHymnalIndex } from "./hymnal";

export type { ConductingScript } from "./conducting-read";

export async function getConductingRows(meetingId: string) {
  return readConductingRows(await createClient(), meetingId, { getWardName, getHymnalIndex });
}
