import type { SupabaseClient } from "@supabase/supabase-js";

const publicObjectPath = "/storage/v1/object/public/";

/** Removes an image stored by this Supabase project after its row is removed. */
export async function deleteStorageImageAtUrl(supabase: SupabaseClient, url: string | null | undefined): Promise<void> {
  if (!url) return;
  try {
    const object = URL.parse(url);
    if (!object) return;
    const offset = object.pathname.indexOf(publicObjectPath);
    if (offset < 0) return;
    const objectPath = object.pathname.slice(offset + publicObjectPath.length);
    const slash = objectPath.indexOf("/");
    if (slash <= 0) return;

    const bucket = objectPath.slice(0, slash);
    const path = decodeURIComponent(objectPath.slice(slash + 1));
    if (!path || path.split("/").some((segment) => segment === "." || segment === "..")) return;
    const storage = supabase.storage.from(bucket);
    const expected = URL.parse(storage.getPublicUrl(path).data.publicUrl);
    if (!expected || object.origin !== expected.origin || object.pathname !== expected.pathname) return;
    await storage.remove([path]);
  } catch {
    // Storage cleanup should never turn a successful row deletion into an error.
  }
}
