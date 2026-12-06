import type { AnnouncementRecord } from "./announcement-form";
import { createClient } from "@/lib/supabase/server";
import { archiveExpiredAnnouncements } from "./announcement-archive";

export async function sweepPastAnnouncements(client?: Awaited<ReturnType<typeof createClient>>): Promise<void> {
  try {
    await archiveExpiredAnnouncements(client ?? await createClient());
  } catch (error) {
    console.error("Could not archive expired announcements.", error);
  }
}

export * from "@/lib/data/announcement-schedule";

export { parseAnnouncementFormData, type AnnouncementRecord, type ParsedAnnouncementFields } from "./announcement-form";

/**
 * One announcement's full editable row, for the new form-based editor
 * (`app/announcements/[id]/edit/page.tsx`, 2026-11-14) -- every field
 * `AnnouncementForm` can pre-fill, plus `status` and `image_url` (not
 * part of `ParsedAnnouncementFields` since neither is read from the
 * submit form itself: `status` is always "published" on a brand-new
 * submission, and the image is a Storage upload, not a plain field).
 */
export async function getAnnouncementById(id: string): Promise<AnnouncementRecord | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("announcements")
    .select(
      "id, title, body, organization, announcement_type, audience, where_announced, start_date, start_time, end_date, end_time, location, link_url, image_url, recurrence, recurrence_day_of_week, recurrence_nth_occurrence, recurrence_day_of_month, status"
    )
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  return data as AnnouncementRecord;
}
