import type { SupabaseClient } from "@supabase/supabase-js";
import { ANNOUNCEMENT_WHERE, MEETING_TYPE_ANNOUNCEMENT_LABEL, parseMultiSelectValue } from "@/lib/data/announcement-constants";
import { isAnnouncementExpired } from "@/lib/data/announcement-expiry";
import { compareAnnouncementsBySchedule } from "@/lib/data/announcement-schedule";
import { getMountainTimeNow } from "@/lib/data/timezone";

export async function readCollaborativeReview(
  supabase: SupabaseClient, meetingId: string, slug: keyof typeof MEETING_TYPE_ANNOUNCEMENT_LABEL,
) {
  const [announcements, order] = await Promise.all([
    supabase.from("announcements").select("id,title,where_announced,start_date,start_time,end_date,end_time,recurrence").eq("status", "published"),
    supabase.from("collaborative_announcement_order").select("announcement_id,sort_order").eq("meeting_id", meetingId),
  ]);
  if (announcements.error || order.error) throw new Error("Could not load announcements for this meeting.");

  const now = getMountainTimeNow();
  const label = MEETING_TYPE_ANNOUNCEMENT_LABEL[slug];
  const version: Record<string, number> = Object.fromEntries(order.data.map(({ announcement_id, sort_order }) => [announcement_id, sort_order]));
  const items = announcements.data
    .filter((item) => parseMultiSelectValue(item.where_announced, ANNOUNCEMENT_WHERE).includes(label) && !isAnnouncementExpired(item, now))
    .sort((a, b) => (version[a.id] ?? Infinity) - (version[b.id] ?? Infinity) ||
      compareAnnouncementsBySchedule(a, b) || a.id.localeCompare(b.id))
    .map(({ id, title }) => ({ id, title }));
  return { items, version };
}
