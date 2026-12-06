import { createClient } from "@/lib/supabase/server";
import { readUnverifiedProfiles, readVerifiedProfiles, readLinkedProfileIds, type UnverifiedProfile, type VerifiedProfileRow } from "./profile-verification-read";

export type { UnverifiedProfile, VerifiedProfileRow };

/** A real count query rather than fetching every unverified profile
 *  and taking its length -- this runs on every page load for an admin
 *  viewer (AppHeader's own banner), so it stays as cheap as possible. */
export async function getUnverifiedProfileCount(): Promise<number> {
  const supabase = await createClient();
  const linkedIds = await readLinkedProfileIds(supabase);

  let query = supabase.from("profiles").select("id", { count: "exact", head: true });
  if (linkedIds.length > 0) {
    query = query.not("id", "in", `(${linkedIds.join(",")})`);
  }
  const { count, error } = await query;
  return error || count === null ? 0 : count;
}

export async function getUnverifiedProfiles(): Promise<UnverifiedProfile[]> {
  return readUnverifiedProfiles(await createClient());
}

export async function getVerifiedProfiles(): Promise<VerifiedProfileRow[]> {
  return readVerifiedProfiles(await createClient());
}
