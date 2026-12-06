import { createClient } from "@/lib/supabase/server";
import { readArchivedPeople, type ArchivedPerson } from "./archived-people-read";

export type { ArchivedPerson };

export async function getArchivedPeople(): Promise<ArchivedPerson[]> {
  return readArchivedPeople(await createClient());
}
