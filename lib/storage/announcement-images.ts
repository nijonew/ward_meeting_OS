import type { SupabaseClient } from "@supabase/supabase-js";

export const announcementImageBucket = "announcement-images";

export async function removeAnnouncementImage(supabase: SupabaseClient, imageUrl: string | null) {
  if (!imageUrl) return true;
  const storage = supabase.storage.from(announcementImageBucket);
  const base = storage.getPublicUrl("").data.publicUrl;
  if (!imageUrl.startsWith(base)) return true;
  const path = imageUrl.slice(base.length);
  if (!/^[\w.-]+$/.test(path) || path === "." || path === "..") return true;
  return removeUploadedImage(storage, path);
}

export async function removeUploadedImage(storage: ReturnType<SupabaseClient["storage"]["from"]>, path: string) {
  try {
    const { error } = await storage.remove([path]);
    if (!error) return true;
    console.error("Could not clean up uploaded image.", error.message);
  } catch (error) {
    console.error("Could not clean up uploaded image.", error);
  }
  return false;
}
