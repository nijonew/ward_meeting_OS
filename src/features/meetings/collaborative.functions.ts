import { readMeetingAttendees } from "@/lib/data/rotation-workspace";
import { readConductingRows } from "@/lib/data/conducting-read";
import { createServerFn } from "@tanstack/react-start";
import { collaborativeAccess } from "@/lib/data/collaborative-access";
import { meetingFeature } from "@/lib/data/meeting-features";
import { readVisibleMeetingTypesForUser } from "@/lib/data/meeting-type-permissions";
import { hasFeature } from "@/lib/supabase/session-user";
import { readCollaborativeFields } from "./collaborative-fields.server";
import { readCollaborativeReview } from "./collaborative-review.server";
import { isMeetingId, readPrivateMeeting } from "./private-meeting.server";

async function readCollaborativeAccess(id: string) {
  const context = await readPrivateMeeting(id);
  if (context.status !== "ready") return context;

  const { meeting, user, profile, supabase } = context;
  const canPlan = hasFeature(profile, meetingFeature(meeting.slug, "planning"));
  const slug = meeting.slug;
  if (slug === "sacrament-meeting") return { ...context, status: "sacrament", canPlan } as const;

  const canView = !canPlan && (await readVisibleMeetingTypesForUser(supabase, user.id, profile?.features, profile?.personId))
    .includes(meeting.slug);
  const { canRead, canEditNotes, canReadNotes, canChangeAgendaStatus } = collaborativeAccess({
    stage: meeting.stage,
    canPlan,
    canView,
    hasNotesGrant: hasFeature(profile, meetingFeature(meeting.slug, "notes")),
  });
  if (!canRead) return { status: "denied" } as const;

  return {
    ...context,
    meeting: { ...meeting, slug },
    canPlan,
    canChangeAgendaStatus,
    canManageAgenda: meeting.stage !== "archived" && hasFeature(profile, meetingFeature(meeting.slug, "agenda_items")),
    canEditNotes,
    canReadNotes,
    bishopric: meeting.slug === "bishopric-meeting",
  };
}

async function readPreviousMinutes(access: Extract<Awaited<ReturnType<typeof readCollaborativeAccess>>, { status: "ready" }>) {
  const { supabase, meeting, bishopric } = access;
  const { data: previous, error } = await supabase.from("meetings").select("id, date")
    .eq("meeting_type_id", meeting.typeId).lt("date", meeting.date)
    .order("date", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  if (!previous) return null;

  const { data, error: notesError } = await (bishopric
    ? supabase.from("bishopric_minutes").select("text:minutes_body")
    : supabase.from("council_notes").select("text:notes"))
    .eq("meeting_id", previous.id).maybeSingle();
  if (notesError) throw notesError;
  return data?.text ? { date: previous.date, text: data.text } : null;
}

export const getCollaborativeMeeting = createServerFn({ method: "GET" })
  .validator((id: string) => isMeetingId(id) ? id : null)
  .handler(async ({ data: id }) => {
    if (!id) return { status: "missing" } as const;
    const access = await readCollaborativeAccess(id);
    if (access.status === "sacrament") {
      if (!access.canPlan) return { status: "sacrament" } as const;
      if (access.meeting.stage !== "archived") return { status: "sacrament-open" } as const;
      const script = await readConductingRows(access.supabase, id, undefined, { includeArchivedAnnouncements: true });
      return script ? { status: "sacrament-archive", script, cancelled: access.meeting.cancelled } as const
        : { status: "missing" } as const;
    }
    if (access.status !== "ready") return access;

    const { supabase, meeting, canEditNotes, canReadNotes, canPlan, canChangeAgendaStatus, canManageAgenda, bishopric } = access;
    const agendaTable = supabase.from("agenda_items");
    const agendaRequest = (canReadNotes
      ? agendaTable.select("id, title, body, status, notes")
      : agendaTable.select("id, title, body, status"))
      .eq("meeting_id", id).order("sort_order").order("created_at").order("id");
    const [agenda, notes, actionItems, assignees, past, previousMinutes, review, agendaFields] = await Promise.all([
      agendaRequest,
      !canReadNotes ? null : bishopric
        ? supabase.from("bishopric_minutes").select("notes:minutes_body, next_meeting_date").eq("meeting_id", id).maybeSingle()
        : supabase.from("council_notes").select("notes, next_meeting_date").eq("meeting_id", id).maybeSingle(),
      canReadNotes && bishopric
        ? supabase.from("meeting_action_items").select("id, description, completed, due_date, assignee:assigned_to_id(name)")
          .eq("meeting_id", id).order("completed").order("due_date")
        : null,
      canEditNotes && bishopric ? readMeetingAttendees(supabase, meeting.typeId) : [],
      canManageAgenda ? supabase.from("agenda_items").select("id,title,meetings!inner(date)")
        .eq("meetings.meeting_type_id", meeting.typeId).lt("meetings.date", meeting.date)
        .order("meetings(date)", { ascending: false }).order("id").limit(30) : null,
      canReadNotes ? readPreviousMinutes(access) : null,
      readCollaborativeReview(supabase, id, meeting.slug),
      readCollaborativeFields(supabase, id, meeting.typeId, canReadNotes, canPlan && meeting.stage !== "archived" && !meeting.cancelled),
    ]);
    if (agenda.error || notes?.error || actionItems?.error || past?.error) throw new Error("Could not load this meeting’s agenda.");

    return {
      status: "ready",
      meeting,
      canEditNotes,
      canReadNotes,
      canPlan,
      canChangeAgendaStatus,
      canManageAgenda,
      pastAgenda: past?.data.map(({ id, title, meetings }) => ({
        id, title, date: (Array.isArray(meetings) ? meetings[0]?.date : (meetings as { date?: string } | null)?.date) ?? null,
      })) ?? [],
      bishopric,
      agenda: agenda.data.map((item) => ({ ...item, notes: canReadNotes && "notes" in item ? item.notes : null })),
      notes: notes?.data ?? null,
      previousMinutes,
      agendaFields,
      review,
      actionItems: actionItems?.data.map(({ assignee, ...item }) => ({
        ...item, assignee: (Array.isArray(assignee) ? assignee[0]?.name : (assignee as { name?: string } | null)?.name) ?? null,
      })) ?? [],
      assignees,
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

export type CollaborativeAgendaUpdate = { meetingId: string; itemId: string } & (
  { field: "status"; value: "published" | "archived" } |
  { field: "notes"; value: string }
);

export const updateCollaborativeAgenda = createServerFn({ method: "POST" })
  .validator((input: CollaborativeAgendaUpdate) => {
    if (!isMeetingId(input.meetingId) || !isMeetingId(input.itemId)) throw new Error("Invalid agenda item.");
    if (input.field === "notes" && typeof input.value === "string") return { ...input, value: input.value.trim() };
    if (input.field === "status" && (input.value === "published" || input.value === "archived")) return input;
    throw new Error("Invalid agenda update.");
  })
  .handler(async ({ data: update }) => {
    const access = await readCollaborativeAccess(update.meetingId);
    if (access.status !== "ready") return { error: "You can’t edit this agenda item." };
    const allowed = update.field === "notes"
      ? access.canEditNotes
      : access.canChangeAgendaStatus;
    if (!allowed) return { error: "You can’t edit this agenda item." };

    const { data, error } = await access.supabase.from("agenda_items")
      .update(update.field === "notes" ? { notes: update.value || null } : { status: update.value })
      .eq("id", update.itemId).eq("meeting_id", update.meetingId).select("id").maybeSingle();
    return error || !data ? { error: "Could not update this agenda item." } : { success: true };
  });


export const addCollaborativeActionItem = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected an action item form.");
    const meetingId = form.get("meeting_id");
    const description = form.get("description");
    const date = form.get("due_date");
    const person = form.get("assigned_to_id");
    if (!isMeetingId(meetingId) || typeof description !== "string" || !description.trim() || description.length > 2000 ||
      typeof date !== "string" || (date !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(date)) ||
      (person !== "" && !isMeetingId(person))) throw new Error("Enter an action item with a valid due date and assignee.");
    return { meetingId, description: description.trim(), date: date || null, person: person || null };
  })
  .handler(async ({ data: { meetingId, description, date, person } }) => {
    const access = await readCollaborativeAccess(meetingId);
    if (access.status !== "ready" || !access.canEditNotes || !access.bishopric) return { error: "You can’t add an action item here." };
    if (person && !(await readMeetingAttendees(access.supabase, access.meeting.typeId)).some(({ id }) => id === person)) {
      return { error: "Choose a current meeting attendee." };
    }
    const { error } = await access.supabase.from("meeting_action_items")
      .insert({ meeting_id: meetingId, description, assigned_to_id: person, due_date: date });
    return error ? { error: "Could not add this action item." } : { success: true };
  });


type AgendaStructureEdit = { meetingId: string } & (
  { action: "carry"; sourceId: string } |
  { action: "reorder"; expected: string[]; order: string[] }
);

export const editCollaborativeAgendaStructure = createServerFn({ method: "POST" })
  .validator((input: AgendaStructureEdit) => {
    if (!isMeetingId(input?.meetingId)) throw new Error("Invalid meeting.");
    if (input.action === "carry" && isMeetingId(input.sourceId)) return input;
    if (input.action === "reorder" && Array.isArray(input.expected) && Array.isArray(input.order) &&
      input.expected.every(isMeetingId) && input.order.every(isMeetingId)) return input;
    throw new Error("Invalid agenda change.");
  })
  .handler(async ({ data: edit }) => {
    const access = await readCollaborativeAccess(edit.meetingId);
    if (access.status !== "ready" || !access.canManageAgenda) return { error: "You can’t edit this agenda." };

    const { error } = await access.supabase.rpc("edit_collaborative_agenda", {
      p_meeting_id: edit.meetingId, p_action: edit.action,
      ...(edit.action === "carry" ? { p_source_id: edit.sourceId } : { p_expected: edit.expected, p_order: edit.order }),
    });
    return error ? { error: error.message } : { success: true };
  });

type ReviewOrder = { meetingId: string; expected: string[]; order: string[]; version: Record<string, number> };

export const saveCollaborativeReviewOrder = createServerFn({ method: "POST" })
  .validator((input: ReviewOrder) => {
    if (!isMeetingId(input?.meetingId) || !Array.isArray(input.expected) || !Array.isArray(input.order) ||
      !input.expected.every(isMeetingId) || !input.order.every(isMeetingId) ||
      !input.version || typeof input.version !== "object" ||
      !Object.entries(input.version).every(([id, position]) => isMeetingId(id) && Number.isInteger(position))) {
      throw new Error("Choose a valid announcement order.");
    }
    return input;
  })
  .handler(async ({ data }) => {
    const access = await readCollaborativeAccess(data.meetingId);
    if (access.status !== "ready" || !access.canPlan || access.meeting.stage === "archived") {
      return { error: "You can’t reorder these announcements." };
    }
    const { items } = await readCollaborativeReview(access.supabase, data.meetingId, access.meeting.slug);
    const requested = new Set(data.order);
    if (items.length !== data.expected.length || items.some(({ id }, index) => id !== data.expected[index]) ||
      requested.size !== data.order.length || requested.size !== items.length || items.some(({ id }) => !requested.has(id))) {
      return { error: "The announcements changed. Reload them before reordering." };
    }
    const { error } = await access.supabase.rpc("save_collaborative_announcement_order", {
      p_meeting_id: data.meetingId, p_version: data.version, p_order: data.order,
    });
    return error ? { error: error.message } : { success: true };
  });

type AgendaFieldValue = { personId: string | null; text: string | null; guestName: string | null };
type AgendaFieldEdit = { meetingId: string; key: string; expected: AgendaFieldValue; value: AgendaFieldValue };

export const saveCollaborativeAgendaField = createServerFn({ method: "POST" })
  .validator((edit: AgendaFieldEdit) => {
    const validValue = (value: AgendaFieldValue) => value &&
      (value.personId === null || isMeetingId(value.personId)) &&
      (value.text === null || typeof value.text === "string" && value.text.length <= 10000) &&
      // Same 200 cap sacrament_speakers_*/sacrament_visiting_authorities
      // already use for a written-in name.
      (value.guestName === null || typeof value.guestName === "string" && value.guestName.length <= 200) &&
      // A role is filled by a member or by a write-in, never both. The RPC
      // rejects this too; catching it here gives a clearer message.
      !(value.personId !== null && value.guestName !== null);
    if (!isMeetingId(edit?.meetingId) || typeof edit.key !== "string" || !/^[a-z0-9_]{1,100}$/i.test(edit.key) ||
      !validValue(edit.expected) || !validValue(edit.value)) throw new Error("Invalid agenda field.");
    return edit;
  })
  .handler(async ({ data }) => {
    const access = await readCollaborativeAccess(data.meetingId);
    if (access.status !== "ready" || !access.canPlan || access.meeting.stage === "archived" || access.meeting.cancelled) {
      return { error: "You can’t edit agenda fields for this meeting." };
    }
    const { fields, people } = await readCollaborativeFields(access.supabase, data.meetingId, access.meeting.typeId, true, true);
    const field = fields.find(({ key }) => key === data.key);
    if (!field) return { error: "This field is no longer on the agenda." };
    if (data.value.personId && data.value.personId !== field.personId && !people.some(({ id }) => id === data.value.personId)) {
      return { error: "Choose an eligible person." };
    }
    const { error } = await access.supabase.rpc("save_collaborative_agenda_field", {
      p_meeting_id: data.meetingId, p_key: data.key,
      p_expected_person: data.expected.personId, p_expected_text: data.expected.text, p_expected_guest: data.expected.guestName,
      p_person: data.value.personId, p_text: data.value.text?.trim() || null, p_guest: data.value.guestName?.trim() || null,
    });
    return error ? { error: ["40001", "22023", "42501", "P0002"].includes(error.code) ? error.message : "Could not save the agenda field." }
      : { success: true };
  });
