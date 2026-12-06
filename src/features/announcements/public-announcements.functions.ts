import { createServerFn } from "@tanstack/react-start";
import { createPublicClient } from "@/src/supabase.server";
import { isAnnouncementExpired } from "@/lib/data/announcement-expiry";
import { getMountainTimeNow } from "@/lib/data/timezone";
import type { PublicAnnouncement } from "@/lib/data/public-announcement";

export const listPublicAnnouncements = createServerFn({ method: "GET" })
  .handler(async (): Promise<PublicAnnouncement[]> => {
    const { data, error } = await createPublicClient()
      .from("announcements")
      .select("id, title, body, start_date, start_time, end_date, end_time, location, link_url, image_url, recurrence, recurrence_day_of_week, recurrence_nth_occurrence, recurrence_day_of_month")
      .eq("status", "published")
      .order("created_at", { ascending: false });

    if (error) throw new Error("Could not load published announcements.");
    const now = getMountainTimeNow();
    return data.filter((item) => !isAnnouncementExpired(item, now));
  });
