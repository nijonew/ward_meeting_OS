import { createServerFn } from "@tanstack/react-start";
import { isMeetingId, readPrivateMeeting } from "./private-meeting.server";
import { agendaFieldGroups, parseAgendaBaseline } from "@/lib/data/agenda-form-fields";
import { writeAgendaGrid } from "@/lib/data/agenda-grid-write";
import { readSacramentAgenda } from "./sacrament-agenda.server";
import { resolveHymnTitle } from "@/lib/data/hymnal-shared";
import { appendProgramItem, editProgramItems } from "@/lib/data/program-item-write";
import { writeProgramMusic } from "@/lib/data/program-music-write";
import { meetingFeature } from "@/lib/data/meeting-features";
import { readActivePeople } from "@/lib/data/people-read";
import { writeProgramSpeaker } from "@/lib/data/program-speaker-write";
import { readSacramentPlanningData } from "@/lib/data/sacrament-planning-read";
import { readSacramentProgramItems } from "@/lib/data/sacrament-program-read";
import { resolveProgramItems } from "@/lib/data/sacrament-program-shared";
import { normalizeVisitingIdentity, type VisitorIdentity } from "./visitor-identity";
import { isTemplateFormat } from "./template.shared";
import { hasFeature } from "@/lib/supabase/session-user";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function readMeetingId(input: unknown) {
  if (typeof input !== "string" || !uuid.test(input)) throw new Error("Invalid meeting.");
  return input;
}

async function planningContext(id: string) {
  const context = await readPrivateMeeting(id);
  if (context.status !== "ready") return context;
  const { user, profile, supabase, meeting } = context;
  const { slug } = meeting;
  const isSacrament = slug === "sacrament-meeting";
  if (!hasFeature(profile, meetingFeature(slug, "planning"))) {
    if (!isSacrament) return { status: "read-only" } as const;
    return { status: hasFeature(profile, "sacrament_conducting") ? "conducting" : "public" } as const;
  }
  if (meeting.stage === "archived") return { status: "archived", isSacrament } as const;
  if (!isSacrament) return { status: "collaborative" } as const;
  return {
    status: "ready",
    supabase,
    userId: user.id,
    meetingTypeId: meeting.typeId,
    meeting: { title: meeting.title, date: meeting.date, cancelled: meeting.cancelled },
    canConduct: hasFeature(profile, "sacrament_conducting"),
    canManageRabnm: hasFeature(profile, "sacrament_rabnm"),
  } as const;
}

export const getMeetingPlanning = createServerFn({ method: "GET" })
  .validator((id: string) => typeof id === "string" && uuid.test(id) ? id : null)
  .handler(async ({ data: id }) => {
    if (!id) return { status: "missing" } as const;
    const context = await planningContext(id);
    if (context.status !== "ready") return context;
    const { supabase, meeting, canConduct, canManageRabnm, meetingTypeId } = context;
    const [planning, items, people] = await Promise.all([
      readSacramentPlanningData(supabase, id),
      readSacramentProgramItems(supabase, id),
      readActivePeople(supabase),
    ]);
    const agenda = await readSacramentAgenda(supabase, id, meetingTypeId, planning, people);
    const program = resolveProgramItems(items, planning.music, planning.speakersAdults, planning.speakersYouth);
    return {
      status: "ready",
      meeting,
      canConduct,
      canManageRabnm,
      specialFormat: planning.planning?.special_format ?? "standard",
      readyForPublic: planning.planning?.ready_for_public ?? false,
      program,
      agenda,
      people,
    } as const;
  });

function readPlanningForm(form: FormData) {
  if (!(form instanceof FormData)) throw new Error("Expected a planning form.");
  return { form, id: readMeetingId(form.get("meeting_id")) };
}

export const saveSacramentMeetingFormat = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    const { id, form: fields } = readPlanningForm(form);
    const format = fields.get("special_format");
    if (!isTemplateFormat(format)) throw new Error("Choose a valid meeting format.");
    return { id, format };
  })
  .handler(async ({ data: { id, format } }) => {
    const context = await planningContext(id);
    if (context.status !== "ready") return { error: "You can’t edit this meeting." };
    const { error } = await context.supabase.rpc("apply_sacrament_meeting_format", { p_meeting_id: id, p_format: format });
    return error ? { error: error.message } : { success: true };
  });

type VisitorEdit =
  | { action: "add"; value: VisitorIdentity }
  | { action: "edit"; visitorId: string; expected: VisitorIdentity; value: VisitorIdentity }
  | { action: "remove"; visitorId: string; expected: VisitorIdentity };

function isVisitorIdentity(input: VisitorIdentity) {
  return input && (input.personId === null || isMeetingId(input.personId)) &&
    (input.guestName === null || (typeof input.guestName === "string" && input.guestName.length <= 200));
}

export const changeSacramentVisitor = createServerFn({ method: "POST" })
  .validator((input: { id: string; edit: VisitorEdit }) => {
    if (!isMeetingId(input?.id) || !input.edit) throw new Error("Invalid visitor.");
    const { edit } = input;
    if (edit.action === "add" && isVisitorIdentity(edit.value)) return input;
    if (edit.action === "edit" && isMeetingId(edit.visitorId) && isVisitorIdentity(edit.expected) && isVisitorIdentity(edit.value)) return input;
    if (edit.action === "remove" && isMeetingId(edit.visitorId) && isVisitorIdentity(edit.expected)) return input;
    throw new Error("Invalid visitor.");
  })
  .handler(async ({ data: { id, edit } }) => {
    const context = await planningContext(id);
    if (context.status !== "ready") return { error: "You can’t edit this meeting." };
    const value = edit.action === "remove" ? null : normalizeVisitingIdentity(edit.value);
    if (edit.action !== "remove" && !value) return { error: "Choose one person or enter a guest name." };
    const { error } = await context.supabase.rpc("change_sacrament_visitor", {
      p_meeting_id: id, p_action: edit.action,
      ...(edit.action !== "add" && {
        p_visitor_id: edit.visitorId, p_expected_person_id: edit.expected.personId, p_expected_guest_name: edit.expected.guestName,
      }),
      ...(value && { p_person_id: value.personId, p_guest_name: value.guestName }),
    });
    return error ? { error: error.message } : { success: true };
  });

export const saveMeetingPublication = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    const { id, form: fields } = readPlanningForm(form);
    return { id, ready: fields.get("ready_for_public") === "on" };
  })
  .handler(async ({ data: { id, ready } }) => {
    const context = await planningContext(id);
    if (context.status !== "ready") return { error: "You can’t edit this meeting." };
    const { error } = await context.supabase.from("sacrament_planning")
      .upsert({ meeting_id: id, ready_for_public: ready, updated_at: new Date().toISOString() }, { onConflict: "meeting_id" });
    return error ? { error: "Could not save publication settings." } : { success: true };
  });

export const saveMeetingSpeaker = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    const { id, form: fields } = readPlanningForm(form);
    const slot = fields.get("slot");
    const person = fields.get("person_id");
    const guest = fields.get("guest_name");
    if (typeof slot !== "string" || !/^(youth_)?speaker_[1-9]$/.test(slot)) throw new Error("Invalid speaker slot.");
    if (person && (typeof person !== "string" || !uuid.test(person))) throw new Error("Invalid person.");
    if (typeof guest !== "string" || guest.length > 200) throw new Error("Invalid guest name.");
    return { id, slot, personId: typeof person === "string" && person ? person : null, guestName: guest.trim() || null };
  })
  .handler(async ({ data: { id, slot, personId, guestName } }) => {
    const context = await planningContext(id);
    if (context.status !== "ready") return { error: "You can’t edit this meeting." };
    const { supabase } = context;
    const { data: item, error } = await supabase.from("sacrament_program_items").select("id")
      .eq("meeting_id", id).eq("item_key", slot).maybeSingle();
    if (error || !item) return { error: "This speaker slot is no longer on the program." };

    const table = slot.startsWith("youth_") ? "sacrament_speakers_youth" : "sacrament_speakers_adults";
    const result = await writeProgramSpeaker(supabase, id, table, slot, personId, guestName);
    return result.error ? { error: "Could not save the speaker." } : { success: true };
  });

export const addMeetingProgramItem = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    const { id, form: fields } = readPlanningForm(form);
    const itemKey = fields.get("item_key");
    if (typeof itemKey !== "string") throw new Error("Choose a program item.");
    return { id, itemKey };
  })
  .handler(async ({ data: { id, itemKey } }) => {
    const context = await planningContext(id);
    if (context.status !== "ready") return { error: "You can’t edit this meeting." };
    return appendProgramItem(context.supabase, id, itemKey);
  });

export const saveMeetingMusic = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    const { id, form: fields } = readPlanningForm(form);
    const slot = fields.get("slot");
    const accompanist = fields.get("accompanist_id");
    if (typeof slot !== "string" || !/^(musical_number_[1-9]|intermediate_hymn(_[1-9]\d*)?)$/.test(slot)) {
      throw new Error("Invalid music slot.");
    }
    if (accompanist && (typeof accompanist !== "string" || !uuid.test(accompanist))) throw new Error("Invalid accompanist.");
    function text(name: string, max: number) {
      const value = fields.get(name);
      if (value === null) return null;
      if (typeof value !== "string" || value.length > max) throw new Error("Invalid music details.");
      return value.trim() || null;
    }
    const musical = slot.startsWith("musical_number_");
    return {
      id, slot,
      type: musical ? "musical_number" as const : "intermediate_hymn" as const,
      hymnNumber: musical ? null : text("hymn_number", 32),
      pieceName: text("piece_name", 200),
      performer: musical ? text("performer", 200) : null,
      accompanistId: musical && typeof accompanist === "string" && accompanist ? accompanist : null,
    };
  })
  .handler(async ({ data: { id, slot, type, hymnNumber, pieceName, performer, accompanistId } }) => {
    const context = await planningContext(id);
    if (context.status !== "ready") return { error: "You can’t edit this meeting." };
    const { supabase, userId } = context;
    const { data: item, error } = await supabase.from("sacrament_program_items").select("id")
      .eq("meeting_id", id).eq("item_key", slot).maybeSingle();
    if (error || !item) return { error: "This music slot is no longer on the program." };

    let title = pieceName;
    if (hymnNumber && !title) {
      const { data, error } = await supabase.from("hymnal_songs").select("songbook, number, title");
      if (error) return { error: "Could not look up the hymn title." };
      title = resolveHymnTitle(hymnNumber, data);
    }

    const result = await writeProgramMusic(supabase, id, userId, type, slot, {
      hymnNumber, pieceName: title, performer, accompanistId,
    });
    return result.error ? { error: "Could not save the music." } : { success: true };
  });

export const removeMeetingProgramItem = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    const { id, form: fields } = readPlanningForm(form);
    const itemId = fields.get("item_id");
    if (typeof itemId !== "string" || !uuid.test(itemId)) throw new Error("Invalid program item.");
    return { id, itemId };
  })
  .handler(async ({ data: { id, itemId } }) => {
    const context = await planningContext(id);
    if (context.status !== "ready") return { error: "You can’t edit this meeting." };
    return editProgramItems(context.supabase, id, { operation: "remove", itemId });
  });

export const reorderMeetingProgram = createServerFn({ method: "POST" })
  .validator((input: { id: string; expectedOrder: string[]; newOrder: string[] }) => {
    const id = readMeetingId(input.id);
    const validOrder = (order: unknown): order is string[] =>
      Array.isArray(order) && order.every((value) => typeof value === "string" && uuid.test(value));
    if (!validOrder(input.expectedOrder) || !validOrder(input.newOrder)) throw new Error("Invalid program order.");
    return { ...input, id };
  })
  .handler(async ({ data: { id, expectedOrder, newOrder } }) => {
    const context = await planningContext(id);
    if (context.status !== "ready") return { error: "You can’t edit this meeting." };
    return editProgramItems(context.supabase, id, { operation: "reorder", expectedOrder, newOrder });
  });

export const saveMeetingAgenda = createServerFn({ method: "POST" })
  .validator((form: FormData) => readPlanningForm(form))
  .handler(async ({ data: { id, form } }) => {
    const context = await planningContext(id);
    if (context.status !== "ready") return { error: "You can’t edit this meeting." };
    const { supabase, userId, meetingTypeId } = context;
    const baseline = parseAgendaBaseline(form.get("agenda_baseline"));
    if (!baseline) return { error: "The agenda changed. Reload it and try again.", conflict: true };
    const [planning, people] = await Promise.all([readSacramentPlanningData(supabase, id), readActivePeople(supabase)]);
    const agenda = await readSacramentAgenda(supabase, id, meetingTypeId, planning, people);
    const current = new Map([...agenda.opening, ...agenda.closing].flatMap(agendaFieldGroups).flatMap(Object.entries));
    const patch = new FormData();
    for (const [name, value] of form) {
      if (name === "meeting_id" || name === "agenda_baseline") continue;
      if (!current.has(name) || typeof value !== "string") return { error: "The agenda changed. Reload it and try again.", conflict: true };
      if (baseline.get(name) !== current.get(name)) {
        return { error: "Someone else changed this part of the agenda. Reload it before saving.", conflict: true };
      }
      patch.append(name, value);
    }

    return writeAgendaGrid(supabase, id, userId, patch, async (numbers) => {
      if (numbers.length === 0) return new Map();
      const { data, error } = await supabase.from("hymnal_songs").select("songbook, number, title");
      if (error) throw new Error("Could not load the hymnal.");
      const titles = new Map<string, string>();
      for (const number of numbers) {
        const title = resolveHymnTitle(number, data);
        if (title) titles.set(number, title);
      }
      return titles;
    }, baseline);
  });
