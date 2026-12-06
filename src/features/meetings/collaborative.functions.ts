import { createServerFn } from "@tanstack/react-start";
import { collaborativeAccess } from "@/lib/data/collaborative-access";
import { meetingFeature } from "@/lib/data/meeting-features";
import { readVisibleMeetingTypesForUser } from "@/lib/data/meeting-type-permissions";
import { hasFeature } from "@/lib/supabase/session-user";
import { isMeetingId, readPrivateMeeting } from "./private-meeting.server";

async function readCollaborativeAccess(id: string) {
  const context = await readPrivateMeeting(id);
  if (context.status !== "ready") return context;

  const { meeting, user, profile, supabase } = context;
  const canPlan = hasFeature(profile, meetingFeature(meeting.slug, "planning"));
  if (meeting.slug === "sacrament-meeting") return { status: "sacrament" } as const;

  const canView = !canPlan && (await readVisibleMeetingTypesForUser(supabase, user.id, profile?.features, profile?.personId))
    .includes(meeting.slug);
  const { canRead, canEditNotes, canReadNotes } = collaborativeAccess({
    stage: meeting.stage,
    canPlan,
    canView,
    hasNotesGrant: hasFeature(profile, meetingFeature(meeting.slug, "notes")),
  });
  if (!canRead) return { status: "denied" } as const;

  return {
    ...context,
    canPlan,
    canEditNotes,
    canReadNotes,
    bishopric: meeting.slug === "bishopric-meeting",
  };
}

export const getCollaborativeMeeting = createServerFn({ method: "GET" })
  .validator((id: string) => isMeetingId(id) ? id : null)
  .handler(async ({ data: id }) => {
    if (!id) return { status: "missing" } as const;
    const access = await readCollaborativeAccess(id);
    if (access.status !== "ready") return access;

    const { supabase, meeting, canEditNotes, canReadNotes, canPlan, bishopric } = access;
    const agendaRequest = supabase.from("agenda_items").select("id, title, body, status, submitted_by_name")
      .eq("meeting_id", id).order("sort_order").order("created_at");
    const [agenda, notes, actionItems] = await Promise.all([
      agendaRequest,
      !canReadNotes ? null : bishopric
        ? supabase.from("bishopric_minutes").select("notes:minutes_body, next_meeting_date").eq("meeting_id", id).maybeSingle()
        : supabase.from("council_notes").select("notes, next_meeting_date").eq("meeting_id", id).maybeSingle(),
      canReadNotes && bishopric
        ? supabase.from("meeting_action_items").select("id, description, completed, due_date")
          .eq("meeting_id", id).order("completed").order("due_date")
        : null,
    ]);
    if (agenda.error || notes?.error || actionItems?.error) throw new Error("Could not load this meeting’s agenda.");

    return {
      status: "ready",
      meeting,
      canEditNotes,
      canReadNotes,
      canPlan,
      bishopric,
      agenda: agenda.data,
      notes: notes?.data ?? null,
      actionItems: actionItems?.data ?? [],
    } as const;
  });

export const saveCollaborativeNotes = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected a meeting form.");
    const id = form.get("meeting_id");
    const notes = form.get("notes");
    const date = form.get("next_meeting_date");
    if (!isMeetingId(id) || typeof notes !== "string" || typeof date !== "string") throw new Error("Invalid meeting form.");
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Invalid meeting date.");
    return { id, notes: notes.trim() || null, date: date || null };
  })
  .handler(async ({ data: { id, notes, date } }) => {
    const access = await readCollaborativeAccess(id);
    if (access.status !== "ready" || !access.canEditNotes) return { error: "You can’t edit these notes." };

    const { supabase, bishopric } = access;
    const payload = { meeting_id: id, next_meeting_date: date, updated_at: new Date().toISOString() };
    const { error } = bishopric
      ? await supabase.from("bishopric_minutes").upsert({ ...payload, minutes_body: notes }, { onConflict: "meeting_id" })
      : await supabase.from("council_notes").upsert({ ...payload, notes }, { onConflict: "meeting_id" });
    return error ? { error: "Could not save meeting notes." } : { success: true };
  });

export const setCollaborativeActionItem = createServerFn({ method: "POST" })
  .validator((input: { meetingId: string; itemId: string; completed: boolean }) => {
    if (!isMeetingId(input.meetingId) || !isMeetingId(input.itemId) || typeof input.completed !== "boolean") {
      throw new Error("Invalid action item.");
    }
    return input;
  })
  .handler(async ({ data: { meetingId, itemId, completed } }) => {
    const access = await readCollaborativeAccess(meetingId);
    if (access.status !== "ready" || !access.canEditNotes || !access.bishopric) {
      return { error: "You can’t edit this action item." };
    }

    const { data, error } = await access.supabase.from("meeting_action_items")
      .update({ completed }).eq("id", itemId).eq("meeting_id", meetingId).select("id").maybeSingle();
    return error || !data ? { error: "Could not update this action item." } : { success: true };
  });
