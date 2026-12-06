import { availableAnnouncementPulls } from "./announcement-pull-pool";
import { isAnnouncementExpired } from "./announcement-expiry";
import { getMountainTimeNow } from "./timezone";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PulledAnnouncement } from "./sacrament-announcements";

export const ANNOUNCEMENT_COLUMNS =
  "id, title, body, organization, location, start_date, start_time, end_date, end_time, link_url, recurrence, recurrence_day_of_week, recurrence_nth_occurrence, recurrence_day_of_month";

function toPulledAnnouncement(raw: unknown): PulledAnnouncement | null {
  if (!raw) return null;
  const r = Array.isArray(raw) ? raw[0] : raw;
  return (r as PulledAnnouncement) ?? null;
}

export async function readAnnouncementsByPlannedElement(
  supabase: SupabaseClient,
  meetingId: string,
  options: { includeArchived?: boolean } = {}
): Promise<Map<string, PulledAnnouncement[]>> {
  const { data, error } = await supabase
    .from("sacrament_announcement_pulls")
    .select(`planned_element_id, sort_order, announcements(${ANNOUNCEMENT_COLUMNS}, status)`)
    .eq("meeting_id", meetingId)
    .order("sort_order", { ascending: true }).order("announcement_id");
  if (error) throw new Error("Could not load this meeting’s announcements.");
  const now = getMountainTimeNow();

  const result = new Map<string, PulledAnnouncement[]>();
  for (const row of (data ?? []) as { planned_element_id: string; announcements: unknown }[]) {
    const raw = Array.isArray(row.announcements) ? row.announcements[0] : row.announcements;
    const status = (raw as { status?: string } | null)?.status;
    if (!options.includeArchived && status !== "published") continue;
    const announcement = toPulledAnnouncement(raw);
    if (!announcement || (!options.includeArchived && isAnnouncementExpired(announcement, now))) continue;
    const list = result.get(row.planned_element_id);
    if (list) list.push(announcement);
    else result.set(row.planned_element_id, [announcement]);
  }
  return result;
}


export async function readPullableAnnouncements(supabase: SupabaseClient, meetingId: string): Promise<PulledAnnouncement[]> {
  const [pulls, announcements] = await Promise.all([
    supabase.from("sacrament_announcement_pulls").select("announcement_id").eq("meeting_id", meetingId),
    supabase.from("announcements").select(ANNOUNCEMENT_COLUMNS).eq("status", "published").order("title"),
  ]);
  if (pulls.error || announcements.error) throw new Error("Could not load available announcements.");
  return availableAnnouncementPulls(announcements.data, pulls.data.map(({ announcement_id }) => announcement_id), getMountainTimeNow());
}
