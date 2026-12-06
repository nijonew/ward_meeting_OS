import type { SupabaseClient } from "@supabase/supabase-js";
import type { MeetingTypeSlug } from "@/lib/types";
import { weeklyDates } from "./cadence";
import { ALL_TEACHING_CLASS_OPTIONS } from "./teaching-permissions";

export interface MeetingCancellationRow {
  id: string;
  start_date: string;
  end_date: string;
  reason: string;
  meeting_type_slugs: MeetingTypeSlug[];
  cancel_youth_activities: boolean;
  cancel_second_hour_classes: boolean;
}

export async function readMeetingCancellations(supabase: SupabaseClient, { strict = false } = {}): Promise<MeetingCancellationRow[]> {
  const { data, error } = await supabase
    .from("meeting_cancellations")
    .select("id, start_date, end_date, reason, meeting_type_slugs, cancel_youth_activities, cancel_second_hour_classes")
    .order("start_date", { ascending: false }).order("id");
  if (strict && error) throw new Error("Could not load cancellation windows.");
  return (data ?? []) as MeetingCancellationRow[];
}

export async function applyMeetingCancellations(supabase: SupabaseClient): Promise<void> {
  const windows = await readMeetingCancellations(supabase, { strict: true });
  if (!await applyCancellationWindows(supabase, windows)) throw new Error("Could not apply cancellation windows.");
}

export async function applyCancellationWindows(
  supabase: SupabaseClient,
  windows: readonly Omit<MeetingCancellationRow, "id">[],
): Promise<boolean> {
  if (!windows.length) return true;
  const types = windows.some((window) => window.meeting_type_slugs.length)
    ? await supabase.from("meeting_types").select("id, slug")
    : null;
  const ids = new Map(types?.data?.map(({ id, slug }) => [slug, id]));
  let applied = !types?.error;

  // Process overlapping windows in priority order so the first reason sticks.
  for (const window of windows) {
    const typeIds = window.meeting_type_slugs.flatMap((slug) => {
      const id = ids.get(slug);
      return id ? [id] : [];
    });
    const fields = { cancelled: true as const, cancellation_note: window.reason };
    const [meetings, activities, classes] = await Promise.all([
      typeIds.length ? supabase.from("meetings").update(fields)
        .gte("date", window.start_date).lte("date", window.end_date)
        .in("meeting_type_id", typeIds).eq("cancelled", false) : null,
      window.cancel_youth_activities ? supabase.from("youth_activities").update(fields)
        .gte("activity_date", window.start_date).lte("activity_date", window.end_date)
        .eq("cancelled", false) : null,
      window.cancel_second_hour_classes ? applyClassCancellations(supabase, window, fields) : true,
    ]);
    applied = applied && typeIds.length === window.meeting_type_slugs.length && !meetings?.error && !activities?.error && classes;
  }
  return applied;
}

async function applyClassCancellations(
  supabase: SupabaseClient,
  window: Omit<MeetingCancellationRow, "id">,
  fields: { cancelled: true; cancellation_note: string },
): Promise<boolean> {
  const dates = weeklyDates(new Date(`${window.start_date}T00:00:00`), new Date(`${window.end_date}T00:00:00`), 0);
  if (!dates.length) return true;
  const names = ALL_TEACHING_CLASS_OPTIONS.map(({ value }) => value);

  // Fill missing rows without overwriting teachers, topics, or existing cancellation reasons.
  const { error: insertError } = await supabase.from("teaching_assignments").upsert(
    dates.flatMap((class_date) => names.map((class_name) => ({ class_date, class_name, ...fields }))),
    { onConflict: "class_date,class_name", ignoreDuplicates: true },
  );
  const { error: updateError } = await supabase.from("teaching_assignments").update(fields)
    .in("class_date", dates).in("class_name", names).eq("cancelled", false);
  return !insertError && !updateError;
}
