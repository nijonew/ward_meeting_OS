import type { SupabaseClient } from "@supabase/supabase-js";
import type { Meeting, MeetingLifecycleStage, MeetingTypeSlug } from "@/lib/types";
import { getMountainTimeNow } from "./timezone";
import { applyMeetingCancellations } from "./meeting-cancellation-service";
import { maintainUpcomingMeetings } from "./meeting-schedule-service";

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

/**
 * No scheduled-job infrastructure exists in this app (no Vercel Cron /
 * Supabase pg_cron wired up), so "automatic at end of day" is
 * implemented as a lazy sweep run on every dashboard load instead --
 * eventually consistent (archives on the next page view after the
 * meeting's date passes) rather than exactly at midnight, which is
 * fine for a ward planning tool nobody is watching in real time.
 *
 * A meeting whose date has passed either gets archived (if real
 * activity was recorded, or if it was cancelled -- being cancelled
 * already explains why nothing was entered) or is left as-is and
 * reported back as "no activity" so the dashboard can badge it
 * distinctly from a meeting that was actually run, per the
 * "Auto-archive past meetings" open item in PROJECT_CONTEXT.md.
 *
 * **Performance fix, 2026-10-07** (the user's own report: "the app is
 * extremely slow"): this used to check each past meeting against 9
 * tables one at a time, sequentially -- up to 9 round trips per
 * meeting, times however many past meetings hadn't been archived yet,
 * on every single /dashboard or /calling-planning load. A meeting with
 * genuinely no activity never got skipped on a later run either -- it
 * was rechecked from scratch every time, forever, so this only got
 * worse as more unarchived meetings piled up. Migration `062`'s
 * `meetings_with_real_activity` Postgres function does the same "does
 * any of these 9 tables have a row for this meeting" check entirely in
 * the database, for every candidate meeting at once -- down to exactly
 * 3 round trips total (fetch candidates, one RPC call, one bulk
 * update), regardless of how many past meetings exist.
 */
async function archivePastMeetings(supabase: SupabaseClient): Promise<Set<string>> {
  // Mountain Time, not the server's own UTC clock (2026-10-20 bugfix,
  // the user's own report: "my bishopric meeting for tonight is
  // already archived"). The server (Vercel) runs in UTC, which rolls
  // over to the next calendar day 6-7 hours before midnight actually
  // arrives in Mountain Time -- so for several hours every evening, a
  // meeting scheduled for *today* (Mountain) was being treated as
  // already in the past and auto-archived before it had even
  // happened. Same root cause, same fix, as `getMountainTimeNow`'s own
  // doc comment already describes for the Sacrament Meeting public
  // page -- just never applied here too.
  const { dateIso: todayIso } = getMountainTimeNow();

  const { data: pastMeetings } = await supabase
    .from("meetings")
    .select("id, cancelled")
    .lt("date", todayIso)
    .neq("stage", "archived");

  const noActivityIds = new Set<string>();
  if (!pastMeetings || pastMeetings.length === 0) return noActivityIds;

  const candidates = pastMeetings as { id: string; cancelled: boolean | null }[];
  const { data: activityRows } = await supabase.rpc("meetings_with_real_activity", {
    p_meeting_ids: candidates.map((m) => m.id),
  });
  const hasActivity = new Set(((activityRows ?? []) as { meeting_id: string }[]).map((r) => r.meeting_id));

  const toArchive: string[] = [];
  for (const m of candidates) {
    if (m.cancelled || hasActivity.has(m.id)) {
      toArchive.push(m.id);
    } else {
      noActivityIds.add(m.id);
    }
  }

  if (toArchive.length > 0) {
    await supabase.from("meetings").update({ stage: "archived" }).in("id", toArchive);
  }

  return noActivityIds;
}


export async function readMeetingDirectory(
  supabase: SupabaseClient,
  filter?: { slugs: MeetingTypeSlug[]; past: boolean },
): Promise<Meeting[]> {
  if (filter && !filter.slugs.length) return [];
  await maintainUpcomingMeetings(supabase);
  await applyMeetingCancellations(supabase);
  const noActivityIds = await archivePastMeetings(supabase);
  let query = supabase.from("meetings")
    .select(filter ? "id, date, stage, time_of_day, duration_minutes, cancelled, cancellation_note, meeting_types!inner(slug, name)" : MEETING_SELECT_COLUMNS)
    .order("date");
  if (filter) {
    query = query.in("meeting_types.slug", filter.slugs);
    if (!filter.past) query = query.gte("date", getMountainTimeNow().dateIso);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data.map((row) => ({ ...mapMeetingRow(row), noActivity: noActivityIds.has(row.id) }));
}
