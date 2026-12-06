import { createClient } from "@/lib/supabase/server";
import { readMergeCandidates, readPersonMergeDetail, type MergeCandidate, type PersonMergeDetail } from "./merge-people-read";

export type { MergeCandidate, PersonMergeDetail };

export async function getAllPeopleForMerge(): Promise<MergeCandidate[]> {
  return readMergeCandidates(await createClient());
}

export async function getPersonMergeDetail(personId: string): Promise<PersonMergeDetail | null> {
  return readPersonMergeDetail(await createClient(), personId);
}
