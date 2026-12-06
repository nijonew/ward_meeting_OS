import type { SupabaseClient } from "@supabase/supabase-js";

export interface HistoryEntry {
  meeting_id: string | null; // null for a speaker_prayer_history_import row -- not tied to a real meeting
  date: string;
  person_id: string | null;
  person_name: string; // resolved name, or the guest's name for non-ward speakers
  role: "Opening Prayer" | "Closing Prayer" | "Speaker" | "Youth Speaker" | "Prayer";
  topic: string | null;
  /** The person's `age_group` (migration 029), when known -- used to
   *  split an import-sourced "Speaker" row (which carries no adult/
   *  youth distinction of its own, unlike a real meeting's separate
   *  Speaker/Youth Speaker tables) into the right history list. */
  age_group: "adult" | "youth" | "child" | null;
  /** Set only for a speaker_prayer_history_import row -- lets the page
   *  show a delete control only where one applies (an archived-meeting-
   *  sourced entry is owned by that meeting, not this table). */
  historyImportId?: string;
}

/**
 * Every prayer/speaker assignment from ARCHIVED sacrament meetings, plus
 * every row in `speaker_prayer_history_import` (migration 079,
 * 2026-10-21) -- the ward's own pre-app history, bulk-imported from a
 * real spreadsheet, plus anything logged by hand afterward via this
 * page's own add-entry form. The two sources are merged, not one
 * replacing the other -- a date already covered by a real archived
 * meeting is never duplicated in the import table (the import migration
 * itself skips those rows at insert time). Meetings still in planning/
 * ready/live can still change, so they're excluded until the record is
 * final. For speakers, confirmed=false rows are excluded too (never
 * actually happened as planned) -- prayers have no equivalent flag since
 * sacrament_assignments.confirmed was dropped (migration 041,
 * 2026-09-08): an archived meeting's prayer assignment is taken as
 * having happened once it's filled, same as everything else on that
 * table.
 */
export async function readSpeakerPrayerHistory(supabase: SupabaseClient): Promise<HistoryEntry[]> {

  const { data: sacramentType, error: typeError } = await supabase
    .from("meeting_types")
    .select("id")
    .eq("slug", "sacrament-meeting")
    .maybeSingle();
  if (typeError) throw new Error("Could not load the Sacrament meeting type.");

  const archived = sacramentType ? await supabase
    .from("meetings")
    .select("id, date")
    .eq("meeting_type_id", sacramentType.id)
    .eq("stage", "archived").eq("cancelled", false) : null;
  if (archived?.error) throw new Error("Could not load archived meetings.");
  const archivedMeetings = archived?.data ?? [];

  const dateByMeeting = new Map((archivedMeetings ?? []).map((m) => [m.id, m.date]));
  const meetingIds = (archivedMeetings ?? []).map((m) => m.id);

  const [assignmentsRes, adultsRes, youthRes, peopleRes, importRes] = await Promise.all([
    meetingIds.length > 0
      ? supabase
          .from("sacrament_assignments")
          .select("meeting_id, role, assigned_to_id")
          .in("meeting_id", meetingIds)
          .in("role", ["opening_prayer", "closing_prayer"])
      : Promise.resolve({ data: [], error: null }),
    meetingIds.length > 0
      ? supabase
          .from("sacrament_speakers_adults")
          .select("meeting_id, speaker_id, guest_speaker_name, topic, confirmed")
          .in("meeting_id", meetingIds)
          .eq("confirmed", true)
      : Promise.resolve({ data: [], error: null }),
    meetingIds.length > 0
      ? supabase
          .from("sacrament_speakers_youth")
          .select("meeting_id, speaker_id, guest_speaker_name, topic, confirmed")
          .in("meeting_id", meetingIds)
          .eq("confirmed", true)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("people").select("id, name, age_group"),
    // Historical/manually-logged entries (migration 079, 2026-10-21) --
    // not tied to a real meeting row at all, read alongside the
    // archived-meeting data above rather than replacing it.
    supabase.from("speaker_prayer_history_import").select("id, person_id, role, occurred_on, notes"),
  ]);

  if ([assignmentsRes, adultsRes, youthRes, peopleRes, importRes].some(({ error }) => error)) {
    throw new Error("Could not load speaker and prayer history.");
  }

  const peopleRows = (peopleRes.data ?? []) as { id: string; name: string; age_group: "adult" | "youth" | "child" | null }[];
  const nameById = new Map(peopleRows.map((p) => [p.id, p.name]));
  const ageGroupById = new Map(peopleRows.map((p) => [p.id, p.age_group]));

  const entries: HistoryEntry[] = [];

  for (const row of (assignmentsRes.data ?? []) as { meeting_id: string; role: string; assigned_to_id: string | null }[]) {
    if (!row.assigned_to_id) continue;
    entries.push({
      meeting_id: row.meeting_id,
      date: dateByMeeting.get(row.meeting_id) ?? "",
      person_id: row.assigned_to_id,
      person_name: nameById.get(row.assigned_to_id) ?? "Unknown",
      role: row.role === "opening_prayer" ? "Opening Prayer" : "Closing Prayer",
      topic: null,
      age_group: ageGroupById.get(row.assigned_to_id) ?? null,
    });
  }

  for (const row of (adultsRes.data ?? []) as {
    meeting_id: string;
    speaker_id: string | null;
    guest_speaker_name: string | null;
    topic: string | null;
  }[]) {
    if (!row.speaker_id && !row.guest_speaker_name) continue;
    entries.push({
      meeting_id: row.meeting_id,
      date: dateByMeeting.get(row.meeting_id) ?? "",
      person_id: row.speaker_id,
      person_name: row.speaker_id ? nameById.get(row.speaker_id) ?? "Unknown" : `${row.guest_speaker_name} (guest)`,
      role: "Speaker",
      topic: row.topic,
      age_group: row.speaker_id ? ageGroupById.get(row.speaker_id) ?? null : null,
    });
  }

  for (const row of (youthRes.data ?? []) as {
    meeting_id: string;
    speaker_id: string | null;
    guest_speaker_name: string | null;
    topic: string | null;
  }[]) {
    if (!row.speaker_id && !row.guest_speaker_name) continue;
    entries.push({
      meeting_id: row.meeting_id,
      date: dateByMeeting.get(row.meeting_id) ?? "",
      person_id: row.speaker_id,
      person_name: row.speaker_id ? nameById.get(row.speaker_id) ?? "Unknown" : `${row.guest_speaker_name} (guest)`,
      role: "Youth Speaker",
      topic: row.topic,
      age_group: row.speaker_id ? ageGroupById.get(row.speaker_id) ?? null : null,
    });
  }

  for (const row of (importRes.data ?? []) as {
    id: string;
    person_id: string;
    role: "speaker" | "prayer";
    occurred_on: string;
    notes: string | null;
  }[]) {
    entries.push({
      meeting_id: null,
      date: row.occurred_on,
      person_id: row.person_id,
      person_name: nameById.get(row.person_id) ?? "Unknown",
      role: row.role === "speaker" ? "Speaker" : "Prayer",
      topic: row.notes,
      age_group: ageGroupById.get(row.person_id) ?? null,
      historyImportId: row.id,
    });
  }

  // Ongoing dedup against overlap, not just the one-time import-time
  // check (2026-10-27, the user's own vision for this page: "combine
  // the imported names/dates/info with the data from all recorded
  // sacrament meetings... removing any duplicates/overlap on dates").
  // Migration 079's own import only skipped a date already covered by
  // a real archived meeting *as of the import* -- a meeting that
  // archives *later*, for a date someone already logged by hand here,
  // would otherwise show up twice forever. A meeting-sourced entry
  // always wins; the matching import-sourced row is dropped from the
  // merged list (not deleted from the table -- it's still real data,
  // just superseded by the authoritative meeting record for display).
  const meetingSourcedKeys = new Set(
    entries
      .filter((e) => e.meeting_id !== null && e.person_id)
      .map((e) => `${e.person_id}::${e.date}::${roleCategory(e.role)}`)
  );
  const deduped = entries.filter(
    (e) => e.meeting_id !== null || !e.person_id || !meetingSourcedKeys.has(`${e.person_id}::${e.date}::${roleCategory(e.role)}`)
  );

  return deduped.sort((a, b) => b.date.localeCompare(a.date));
}

/** Opening/Closing Prayer and the bare "Prayer" import role are all the
 *  same category for dedup/grouping purposes; Speaker and Youth Speaker
 *  are the other. */
function roleCategory(role: HistoryEntry["role"]): "speaker" | "prayer" {
  return role === "Speaker" || role === "Youth Speaker" ? "speaker" : "prayer";
}

export interface SpeakingPrayingNote {
  speaking_note: string | null;
  praying_note: string | null;
}

/**
 * The Notes Database's informational flags (migration 079, 2026-10-21 --
 * "Inactive," "Won't Speak," "Won't Pray," "Lives outside of ward," etc.)
 * -- purely informational, shown as a small flag next to a person's name
 * on the history lists. Never used to filter who shows up on those lists,
 * per the user's own explicit decision.
 */
export async function readSpeakingPrayingNotes(supabase: SupabaseClient): Promise<Map<string, SpeakingPrayingNote>> {
  const { data, error } = await supabase.from("people").select("id, speaking_note, praying_note");
  if (error) throw new Error("Could not load speaker and prayer notes.");
  const result = new Map<string, SpeakingPrayingNote>();
  for (const row of (data ?? []) as { id: string; speaking_note: string | null; praying_note: string | null }[]) {
    if (row.speaking_note || row.praying_note) {
      result.set(row.id, { speaking_note: row.speaking_note, praying_note: row.praying_note });
    }
  }
  return result;
}

/**
 * The "Due" list, migration 097, 2026-11-01 -- the user's own design,
 * a manually checkbox-curated list (not a computed one -- see
 * PROJECT_CONTEXT.md's Known open items for the full history of why
 * the earlier computed version was removed, then this different one
 * requested in its place). Scoped per category, matching this page's
 * own three history cards, since someone could be due to speak but
 * not due to pray.
 */
export type DueCategory = "speaker_adult" | "speaker_youth" | "prayer";
export const DUE_CATEGORIES: DueCategory[] = ["speaker_adult", "speaker_youth", "prayer"];

/** Composite `${person_id}::${category}` keys -- one query, checked
 *  directly rather than shaped into a nested Map, since every caller
 *  just needs a cheap "is this person due in this category" lookup. */
export async function readDueFlags(supabase: SupabaseClient): Promise<Set<string>> {
  const { data, error } = await supabase.from("speaker_prayer_due_list").select("person_id, category");
  if (error) throw new Error("Could not load due flags.");
  return new Set(((data ?? []) as { person_id: string; category: string }[]).map((r) => `${r.person_id}::${r.category}`));
}