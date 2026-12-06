import type { SupabaseClient } from "@supabase/supabase-js";
import { removeAnnouncementImage } from "@/lib/storage/announcement-images";
import { isAnnouncementExpired } from "./announcement-expiry";
import { getMountainTimeNow } from "./timezone";

const checkedFields = ["start_date", "start_time", "end_date", "end_time", "image_url", "recurrence"] as const;

export async function archiveExpiredAnnouncements(supabase: SupabaseClient) {
  const now = getMountainTimeNow();
  const { data, error } = await supabase.from("announcements")
    .select("id, start_date, start_time, end_date, end_time, image_url, recurrence")
    .eq("status", "published");
  if (error) throw error;

  const lapsed = data.filter((announcement) => isAnnouncementExpired(announcement, now));
  const results = await Promise.all(lapsed.map(async (announcement) => {
    // A concurrent reschedule, image replacement, or manual archive takes priority.
    let archive = supabase.from("announcements").update({ status: "archived", image_url: null })
      .eq("id", announcement.id).eq("status", "published");
    for (const field of checkedFields) {
      const value = announcement[field];
      archive = value === null ? archive.is(field, null) : archive.eq(field, value);
    }

    const result = await archive.select("id").maybeSingle();
    if (result.error) return { error: result.error };
    if (!result.data) return { archived: false };
    await removeAnnouncementImage(supabase, announcement.image_url);
    return { archived: true };
  }));

  const failed = results.filter((result) => result.error).length;
  if (failed) {
    console.error("Announcement archive writes failed.", results.filter((result) => result.error).map(({ error }) => error?.message));
  }
  return { archived: results.filter((result) => result.archived).length, failed };
}
