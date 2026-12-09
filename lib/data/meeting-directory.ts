import type { SupabaseClient } from "@supabase/supabase-js";
import type { Meeting, MeetingLifecycleStage, MeetingTypeSlug } from "@/lib/types";
import { getMountainTimeNow } from "./timezone";

export const MEETING_SELECT_COLUMNS =
  "id, date, stage, time_of_day, duration_minutes, cancelled, cancellation_note, meeting_types(slug, name)";

export function mapMeetingRow(row: {
  id: string;
  date: string;
  stage: string;
  time_of_day: string | null;
  duration_minutes: number | null;
  cancelled?: boolean | null;
  cancellation_note?: string | null;
  meeting_types: { slug: string; name: string }[] | { slug: string; name: string } | null;
}): Meeting {
  const meetingType = Array.isArray(row.meeting_types) ? row.meeting_types[0] : row.meeting_types;

  return {
    id: row.id,
    meetingType: (meetingType?.slug ?? "sacrament-meeting") as MeetingTypeSlug,
    title: meetingType?.name ?? "Meeting",
    date: row.date,
    stage: row.stage as MeetingLifecycleStage,
    timeOfDay: row.time_of_day,
    durationMinutes: row.duration_minutes,
    cancelled: row.cancelled ?? false,
    cancellationNote: row.cancellation_note ?? null,
  };
}

/** A single meeting by id, for the meeting-page shell (title/date/type) --
 *  deliberately anon-readable, same as every other read in this file, since
 *  the fully public /public page needs this with no session at all. */
export async function readMeetingById(supabase: SupabaseClient, id: string): Promise<Meeting | null> {
  const { data, error } = await supabase.from("meetings").select(MEETING_SELECT_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? mapMeetingRow(data) : null;
}

/** Nearest earlier/later meeting of the same type, by date -- powers the
 *  forward/backward week-to-week navigation on every meeting page.
 *  Cancelled meetings stay in this chain (they're still real meeting
 *  records), matching the Dashboard's own "Show past meetings" convention
 *  of including them rather than skipping them. The destination meeting's
 *  own page re-decides what a given viewer is actually allowed to see,
 *  same as clicking into it from /dashboard -- this just resolves ids. */
export async function readAdjacentMeetingIds(
  supabase: SupabaseClient,
  meetingTypeSlug: MeetingTypeSlug,
  dateIso: string,
): Promise<{ previous: { id: string; date: string } | null; next: { id: string; date: string } | null }> {
  const [{ data: previous }, { data: next }] = await Promise.all([
    supabase.from("meetings").select("id, date, meeting_types!inner(slug)")
      .eq("meeting_types.slug", meetingTypeSlug).lt("date", dateIso)
      .order("date", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("meetings").select("id, date, meeting_types!inner(slug)")
      .eq("meeting_types.slug", meetingTypeSlug).gt("date", dateIso)
      .order("date", { ascending: true }).limit(1).maybeSingle(),
  ]);
  return {
    previous: previous ? { id: previous.id as string, date: previous.date as string } : null,
    next: next ? { id: next.id as string, date: next.date as string } : null,
  };
}

export async function readMeetingDirectory(
  supabase: SupabaseClient,
  filter?: { slugs: MeetingTypeSlug[]; past: boolean },
): Promise<Meeting[]> {
  if (filter && !filter.slugs.length) return [];
  const today = getMountainTimeNow().dateIso;
  let query = supabase.from("meetings")
    .select(filter ? "id, date, stage, time_of_day, duration_minutes, cancelled, cancellation_note, meeting_types!inner(slug, name)" : MEETING_SELECT_COLUMNS)
    .order("date");
  if (filter) {
    query = query.in("meeting_types.slug", filter.slugs);
    if (!filter.past) query = query.gte("date", today);
  }
  const { data, error } = await query;
  if (error) throw error;
  const meetings = data.map(mapMeetingRow);
  const candidates = meetings.filter(({ date, stage, cancelled }) => date < today && stage !== "archived" && !cancelled);
  if (!candidates.length) return meetings;

  const { data: activity, error: activityError } = await supabase.rpc("meetings_with_real_activity", {
    p_meeting_ids: candidates.map(({ id }) => id),
  });
  if (activityError) throw new Error("Could not check past meeting activity.");
  const active = new Set((activity as { meeting_id: string }[]).map(({ meeting_id }) => meeting_id));
  const noActivity = new Set(candidates.filter(({ id }) => !active.has(id)).map(({ id }) => id));
  return meetings.map((meeting) => ({ ...meeting, noActivity: noActivity.has(meeting.id) }));
}
