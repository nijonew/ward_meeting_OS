import { createClient } from "@/lib/supabase/server";
import { readDueFlags, readSpeakerPrayerHistory, readSpeakingPrayingNotes } from "./speaker-prayer-history-read";

export { DUE_CATEGORIES, type DueCategory, type HistoryEntry, type SpeakingPrayingNote } from "./speaker-prayer-history-read";

export async function getSpeakerPrayerHistory() {
  return readSpeakerPrayerHistory(await createClient());
}

export async function getSpeakingPrayingNotes() {
  return readSpeakingPrayingNotes(await createClient());
}

export async function getDueFlags() {
  return readDueFlags(await createClient());
}
