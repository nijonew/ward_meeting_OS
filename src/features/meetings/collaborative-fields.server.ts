import type { SupabaseClient } from "@supabase/supabase-js";
import { readMeetingAttendees } from "@/lib/data/rotation-workspace";
import { readActivePeople } from "@/lib/data/people-read";
import { readPlannedElements, readTemplateElements } from "@/lib/data/meeting-elements-read";
import { personName } from "@/lib/data/calling-roster";

export async function readCollaborativeFields(
  supabase: SupabaseClient, id: string, typeId: string, canReadNotes: boolean, canEdit: boolean,
) {
  const [planned, roles, notes, attendees] = await Promise.all([
    readPlannedElements(supabase, id),
    supabase.from("bishopric_assignments").select("role, assigned_to_id, guest_name, people:assigned_to_id(name)").eq("meeting_id", id),
    canReadNotes ? supabase.from("meeting_element_notes")
      .select("element_key, person_id, text_value, people:person_id(name)").eq("meeting_id", id) : null,
    canEdit ? readMeetingAttendees(supabase, typeId) : [],
  ]);
  if (roles.error || notes?.error) throw new Error("Could not load the agenda assignments.");
  const elements = planned.length ? planned : await readTemplateElements(supabase, typeId);
  const roleByKey = new Map(roles.data.map((role) => [role.role, role]));
  const noteByKey = new Map(notes?.data.map((note) => [note.element_key, note]));
  const fields = elements.flatMap(({ key, label, resolution_kind: kind }) => {
    if (kind === "person_role") {
      const role = roleByKey.get(key);
      // `name` is what gets displayed, so a write-in stands in for a member
      // here -- that keeps the read-only view's "has this been filled in"
      // filter working without it needing to know about guests at all.
      const guestName = role?.guest_name ?? null;
      return [{
        key, label, kind, personId: role?.assigned_to_id ?? null, guestName,
        name: personName(role?.people) ?? guestName, text: null as string | null,
      }];
    }
    if (!canReadNotes || (kind !== "free_text" && kind !== "person_and_text")) return [];
    const note = noteByKey.get(key);
    // No guest column on meeting_element_notes -- see migration 148.
    return [{
      key, label, kind, personId: note?.person_id ?? null, guestName: null as string | null,
      name: personName(note?.people), text: note?.text_value ?? null,
    }];
  });
  const people = canEdit && fields.some(({ kind }) => kind !== "free_text") && !attendees.length
    ? await readActivePeople(supabase) : attendees;
  return { fields, people, canEdit };
}
