import type { SupabaseClient } from "@supabase/supabase-js";
import { MEETING_TYPE_LABELS, type MeetingTypeSlug } from "@/lib/types";
import { formatAnnouncementDate, formatAnnouncementTime } from "./announcement-schedule";
import { PERSON_AND_TEXT_ROTATION_KEYS } from "./rotation-assignment";
import { gridColumnsFor, gridTableFor } from "./rotation-grid-columns";
import { getMountainTimeNow } from "./timezone";

const reminderTypes = ["bishopric-meeting", "ward-council", "youth-council"] as const satisfies readonly MeetingTypeSlug[];
type ReminderMeetingType = (typeof reminderTypes)[number];

export interface ReminderMeetingOption {
  id: string;
  meetingTypeId: string;
  meetingTypeSlug: ReminderMeetingType;
  label: string;
}

type MeetingRow = {
  id: string;
  date: string;
  time_of_day: string | null;
  meeting_type_id: string;
  meeting_types: { slug: ReminderMeetingType } | { slug: ReminderMeetingType }[];
};

function meetingQuery(supabase: SupabaseClient) {
  return supabase.from("meetings").select("id,date,time_of_day,meeting_type_id,meeting_types!inner(slug)")
    .in("meeting_types.slug", reminderTypes)
    .gte("date", getMountainTimeNow().dateIso).eq("cancelled", false).eq("stage", "planning");
}

function toMeetingOption(row: MeetingRow): ReminderMeetingOption {
  const type = Array.isArray(row.meeting_types) ? row.meeting_types[0] : row.meeting_types;
  const date = formatAnnouncementDate(row.date);
  const when = row.time_of_day ? `${date} at ${formatAnnouncementTime(row.time_of_day)}` : date;
  return {
    id: row.id,
    meetingTypeId: row.meeting_type_id,
    meetingTypeSlug: type.slug,
    label: `${MEETING_TYPE_LABELS[type.slug]}, ${when}`,
  };
}

export async function readReminderMeetings(supabase: SupabaseClient) {
  const { data, error } = await meetingQuery(supabase).order("date").order("time_of_day").order("id").limit(18);
  if (error) throw new Error("Could not load upcoming meetings.");
  return (data as MeetingRow[]).map(toMeetingOption);
}

export async function readReminderMeeting(supabase: SupabaseClient, id: string) {
  const { data, error } = await meetingQuery(supabase).eq("id", id).maybeSingle();
  if (error) throw new Error("Could not check this meeting.");
  return data ? toMeetingOption(data as MeetingRow) : null;
}

type Person = { id: string; name: string };
type RelatedPerson = Person | Person[] | null;

export async function readMeetingRoleAssignments(supabase: SupabaseClient, meetingId: string, type: MeetingTypeSlug) {
  const columns = gridColumnsFor(type);
  const roleKeys = columns.filter(({ key }) => !PERSON_AND_TEXT_ROTATION_KEYS.has(key)).map(({ key }) => key);
  const noteKeys = columns.filter(({ key }) => PERSON_AND_TEXT_ROTATION_KEYS.has(key)).map(({ key }) => key);
  const [roles, notes] = await Promise.all([
    roleKeys.length ? supabase.from(gridTableFor(type)).select("role,people(id,name)")
      .eq("meeting_id", meetingId).in("role", roleKeys) : null,
    noteKeys.length ? supabase.from("meeting_element_notes").select("element_key,person:person_id(id,name)")
      .eq("meeting_id", meetingId).in("element_key", noteKeys) : null,
  ]);
  if (roles?.error || notes?.error) throw new Error("Could not load meeting assignments.");

  const peopleByKey = new Map<string, RelatedPerson>();
  for (const row of roles?.data ?? []) peopleByKey.set(row.role, row.people);
  for (const row of notes?.data ?? []) peopleByKey.set(row.element_key, row.person);
  return columns.map(({ key, label }) => {
    const people = peopleByKey.get(key);
    const person = Array.isArray(people) ? people[0] : people;
    return { key, label, personId: person?.id ?? null, personName: person?.name ?? null };
  });
}

export interface EmailableAttendee extends Person {
  email: string;
}

export async function readEmailableAttendees(supabase: SupabaseClient, meetingTypeId: string): Promise<EmailableAttendee[]> {
  const { data: members, error: membershipError } = await supabase.from("meeting_type_members")
    .select("callings!inner(current_holder_id)").eq("meeting_type_id", meetingTypeId).eq("callings.active", true);
  if (membershipError) throw new Error("Could not check meeting membership.");
  const ids = [...new Set(members.flatMap(({ callings }) => {
    const calling = Array.isArray(callings) ? callings[0] : callings;
    return calling?.current_holder_id ? [calling.current_holder_id as string] : [];
  }))];
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("people").select("id,name,profiles:profile_id(email)")
    .in("id", ids).not("profile_id", "is", null).order("name");
  if (error) throw new Error("Could not load meeting recipients.");
  return data.flatMap(({ id, name, profiles }) => {
    const profile = Array.isArray(profiles) ? profiles[0] : profiles;
    const email = typeof profile?.email === "string" ? profile.email.trim() : "";
    return email ? [{ id, name, email }] : [];
  });
}

export function formatReminderDraft(
  meeting: Omit<ReminderMeetingOption, "meetingTypeId">, assignments: Awaited<ReturnType<typeof readMeetingRoleAssignments>>,
  wardName: string, siteUrl: string,
) {
  return {
    subject: `Reminder: ${meeting.label}`,
    body: [
      "Hi all,", "",
      `A quick reminder for our upcoming ${MEETING_TYPE_LABELS[meeting.meetingTypeSlug]}:`, "",
      meeting.label, "",
      ...assignments.map(({ label, personName }) => `${label}: ${personName ?? "(not yet assigned)"}`), "",
      `View the full agenda: ${new URL(`/meetings/${meeting.id}`, siteUrl)}`, "",
      "Thanks!", wardName,
    ].join("\n"),
  };
}
