import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/supabase/get-session-user";
import { getWardEvents } from "./ward-events";
import { getPublishedAnnouncements } from "./general-submissions";
import { getYouthActivities } from "./youth-activities";
import { readCalendarItems } from "./calendar-data";

export type { CalendarItem, CalendarItemKind } from "./calendar-data";

export async function getCalendarItems(rangeStartIso: string, rangeEndIso: string) {
  const [{ user, profile }, supabase] = await Promise.all([getSessionUser(), createClient()]);
  return readCalendarItems({
    supabase, userId: user?.id, profile, rangeStartIso, rangeEndIso,
    getWardEvents, getPublishedAnnouncements, getYouthActivities,
  });
}
