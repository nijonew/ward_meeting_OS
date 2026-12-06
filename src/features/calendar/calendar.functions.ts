import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { isAnnouncementExpired } from "@/lib/data/announcement-expiry";
import { readCalendarItems } from "@/lib/data/calendar-data";
import { calendarMonth } from "@/lib/data/calendar-month";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";

export function calendarSearch(search: Record<string, unknown>) {
  const year = typeof search.y === "string" || typeof search.y === "number" ? Number(search.y) : NaN;
  const month = typeof search.m === "string" || typeof search.m === "number" ? Number(search.m) : NaN;
  return {
    y: Number.isInteger(year) && year >= 100 && year <= 9998 ? year : undefined,
    m: Number.isInteger(month) && month >= 1 && month <= 12 ? month : undefined,
  };
}

export const getCalendar = createServerFn({ method: "GET" })
  .validator(calendarSearch)
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const now = getMountainTimeNow();
    const calendar = calendarMonth(now.dateIso, data.y, data.m);
    const { gridStartIso, gridEndIso } = calendar;
    const supabase = createSessionClient();
    const { user, profile } = await readSessionUser(supabase);

    const items = await readCalendarItems({
      supabase,
      userId: user?.id,
      profile,
      rangeStartIso: gridStartIso,
      rangeEndIso: gridEndIso,
      getWardEvents: async () => {
        const { data, error } = await supabase.from("ward_events")
          .select("event_date, event_time, title, location").eq("status", "published")
          .gte("event_date", gridStartIso).lte("event_date", gridEndIso).order("event_date");
        if (error) throw new Error("Could not load ward events");
        return data;
      },
      getPublishedAnnouncements: async () => {
        const { data, error } = await supabase.from("announcements")
          .select("title, where_announced, start_date, start_time, end_date, end_time, recurrence, recurrence_day_of_week, recurrence_nth_occurrence, recurrence_day_of_month")
          .eq("status", "published").lte("start_date", gridEndIso).order("created_at", { ascending: false });
        if (error) throw new Error("Could not load calendar announcements");
        return data.filter((announcement) => !isAnnouncementExpired(announcement, now));
      },
      getYouthActivities: async () => {
        const { data, error } = await supabase.from("youth_activities")
          .select("activity_date, activity_time, title, group_name, location, cancelled, cancellation_note")
          .gte("activity_date", gridStartIso).lte("activity_date", gridEndIso).order("activity_date");
        if (error) throw new Error("Could not load youth activities");
        return data;
      },
    });
    return { calendar, items, isVerified: Boolean(profile?.isLinked) };
  });
