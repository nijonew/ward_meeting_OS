import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { isWardBusinessSectionOrder, normalizeWardBusinessSectionOrder, type WardBusinessSectionKey, WARD_BUSINESS_SECTION_KEYS } from "@/lib/data/ward-settings";
import { readCallingPlanningRows } from "@/lib/data/calling-planning-read";
import { readSacramentRabnm } from "@/lib/data/sacrament-planning-read";
import { readActivePeople } from "@/lib/data/people-read";
import { readRabnmPlanning } from "@/lib/data/sacrament-rabnm-planning-read";
import { RABNM_PLANNING_TYPES } from "@/lib/data/sacrament-constants";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { isMeetingId, readPrivateMeeting } from "@/src/features/meetings/private-meeting.server";
import { createSessionClient } from "@/src/supabase.server";

async function rabnmAccess() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return { status: "signed-out" } as const;
  if (!hasFeature(profile, "sacrament_rabnm")) return { status: "denied" } as const;
  return { status: "ready", supabase } as const;
}

export const getRabnmQueue = createServerFn({ method: "GET" }).handler(async () => {
  const access = await rabnmAccess();
  if (access.status !== "ready") return access;
  const [pool, people] = await Promise.all([readRabnmPlanning(access.supabase), readActivePeople(access.supabase)]);
  return { status: "ready", pool, people } as const;
});

export const getRabnmForMeeting = createServerFn({ method: "GET" })
  .validator((id: string) => {
    if (!isMeetingId(id)) throw new Error("Invalid meeting.");
    return id;
  })
  .handler(async ({ data: id }) => {
    const access = await readPrivateMeeting(id);
    if (access.status !== "ready" || access.meeting.slug !== "sacrament-meeting" || access.meeting.stage === "archived"
      || !hasFeature(access.profile, "sacrament_rabnm") || !hasFeature(access.profile, "sacrament_planning")) {
      return { status: "denied" } as const;
    }
    const { supabase, meeting } = access;
    const [pool, wardBusiness, plans, people, settings] = await Promise.all([
      readRabnmPlanning(supabase),
      readSacramentRabnm(supabase, id), readCallingPlanningRows(supabase, undefined, id), readActivePeople(supabase),
      supabase.from("ward_settings").select("ward_business_section_order").order("id").limit(1).maybeSingle(),
    ]);
    if (settings.error) throw new Error("Could not load Ward Business settings.");
    const savedSectionOrder: string[] | null = settings.data?.ward_business_section_order ?? null;
    const items = {
      release: wardBusiness.filter(({ type }) => type === "release"),
      new_calling: wardBusiness.filter(({ type }) => type === "new_calling"),
      recognition: wardBusiness.filter(({ type }) => type === "recognition"),
      advancement: wardBusiness.filter(({ type }) => type === "advancement"),
      baptism: wardBusiness.filter(({ type }) => type === "baptism"),
      new_member: wardBusiness.filter(({ type }) => type === "new_member"),
      baby_blessing: wardBusiness.filter(({ type }) => type === "baby_blessing"),
    };
    const labelByPerson = new Map(people.map(({ id, name }) => [id, name]));
    const placed = new Set([...items.release, ...items.new_calling].map((item) => `${item.calling_planning_id}:${item.type}`));
    const callingPool = plans.flatMap((plan) => {
      const candidate = plan.candidate_person_ids.length === 1 ? plan.candidate_person_ids[0] : null;
      return ([
        { side: "new_calling", personId: candidate, status: plan.calling_status },
        { side: "release", personId: plan.release_person_id, status: plan.release_status },
      ] as const).flatMap(({ side, personId, status }) => {
        const person = personId && labelByPerson.get(personId);
        return personId && person && status !== "complete" && !placed.has(`${plan.id}:${side}`)
          ? [{ planId: plan.id, side, personId, person, calling: plan.calling_name }] : [];
      });
    });
    return { status: "ready", pool, items, callingPool, savedSectionOrder, sectionOrder: normalizeWardBusinessSectionOrder(savedSectionOrder), canEditCallings: !meeting.cancelled } as const;
  });

export const changeRabnmQueue = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected a planning form.");
    return form;
  })
  .handler(async ({ data: form }): Promise<{ success?: true; error?: string }> => {
    const access = await rabnmAccess();
    if (access.status !== "ready") return { error: "You can’t manage recognitions and advancements." };

    const action = form.get("action");
    const id = form.get("plan_id");
    const meeting = form.get("meeting_id");
    let args;
    if (action === "remove" && isMeetingId(id)) {
      args = { p_action: action, p_plan_id: id };
    } else if ((action === "place" || action === "return") && isMeetingId(id) && isMeetingId(meeting)) {
      const context = await readPrivateMeeting(meeting);
      if (context.status !== "ready" || context.meeting.slug !== "sacrament-meeting" || context.meeting.stage === "archived"
        || !hasFeature(context.profile, "sacrament_planning")) return { error: "You can’t edit this meeting." };
      args = { p_action: action, p_plan_id: id, p_meeting_id: meeting };
    } else if (action === "create") {
      const type = String(form.get("type") ?? "");
      const people = [...new Set(form.getAll("person_ids"))];
      const event = String(form.get("event_date") ?? "");
      const planned = String(form.get("planned_meeting_date") ?? "");
      if (!RABNM_PLANNING_TYPES.some(({ value }) => value === type)) return { error: "Choose a valid category." };
      if (!people.every(isMeetingId)) return { error: "Choose valid people." };
      for (const value of [event, planned]) {
        if (!value) continue;
        const date = new Date(`${value}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
          return { error: "Enter valid dates." };
        }
      }
      args = {
        p_action: action, p_type: type, p_detail: String(form.get("detail") ?? "").trim() || null,
        p_event_date: event || null, p_planned_date: planned || null,
        p_baby_name: type === "baby_blessing" ? String(form.get("baby_name") ?? "").trim() || null : null,
        p_person_ids: people,
      };
    } else {
      return { error: "Choose a valid planning action." };
    }
    const { error } = await access.supabase.rpc("edit_rabnm_plan", args);
    return error ? { error: ["22023", "P0002", "42501"].includes(error.code) ? error.message : "Could not save the planning change." } : { success: true };
  });

type CallingEdit = { meetingId: string; planId: string; side: "new_calling" | "release" } &
  ({ action: "place"; personId: string } | { action: "return"; itemId: string });

export const editMeetingCalling = createServerFn({ method: "POST" })
  .validator((input: CallingEdit) => {
    if (!isMeetingId(input?.meetingId) || !isMeetingId(input.planId) ||
      (input.side !== "new_calling" && input.side !== "release") ||
      !(input.action === "place" && isMeetingId(input.personId) || input.action === "return" && isMeetingId(input.itemId))) {
      throw new Error("Choose a valid calling change.");
    }
    return input;
  })
  .handler(async ({ data }) => {
    const access = await readPrivateMeeting(data.meetingId);
    if (access.status !== "ready" || access.meeting.slug !== "sacrament-meeting" ||
      access.meeting.stage === "archived" || access.meeting.cancelled ||
      !hasFeature(access.profile, "sacrament_rabnm") || !hasFeature(access.profile, "sacrament_planning")) {
      return { error: "You can’t edit Ward Business for this meeting." };
    }
    const { error } = await access.supabase.rpc("edit_ward_business_calling", {
      p_meeting_id: data.meetingId, p_plan_id: data.planId, p_side: data.side, p_action: data.action,
      ...(data.action === "place" ? { p_person_id: data.personId } : { p_item_id: data.itemId }),
    });
    return error ? { error: ["22023", "P0002", "42501", "40001"].includes(error.code) ? error.message : "Could not update Ward Business." }
      : { success: true };
  });

type SectionOrderEdit = { meetingId: string; expected: string[] | null; order: WardBusinessSectionKey[] };

export const editWardBusinessSectionOrder = createServerFn({ method: "POST" })
  .validator((input: SectionOrderEdit) => {
    if (!isMeetingId(input?.meetingId) || !isWardBusinessSectionOrder(input.order) ||
      (input.expected !== null && (!Array.isArray(input.expected) || !input.expected.every((value) => typeof value === "string")))) {
      throw new Error("Choose an order for all Ward Business sections.");
    }
    return input;
  })
  .handler(async ({ data }) => {
    const access = await readPrivateMeeting(data.meetingId);
    if (access.status !== "ready" || access.meeting.slug !== "sacrament-meeting" ||
      access.meeting.stage === "archived" || access.meeting.cancelled ||
      !hasFeature(access.profile, "sacrament_rabnm") || !hasFeature(access.profile, "sacrament_planning")) {
      return { error: "You can’t reorder Ward Business." };
    }
    const { error } = await access.supabase.rpc("save_ward_business_section_order", { p_expected: data.expected, p_order: data.order });
    return error ? { error: ["22023", "P0002", "42501", "40001"].includes(error.code) ? error.message : "Could not save the section order." }
      : { success: true };
  });

type ItemOrderEdit = { meetingId: string; section: WardBusinessSectionKey; expected: string[]; order: string[] };

export const editWardBusinessItemOrder = createServerFn({ method: "POST" })
  .validator((input: ItemOrderEdit) => {
    if (!isMeetingId(input?.meetingId) || !WARD_BUSINESS_SECTION_KEYS.includes(input.section) ||
      !Array.isArray(input.expected) || !input.expected.every(isMeetingId) ||
      !Array.isArray(input.order) || !input.order.every(isMeetingId)) throw new Error("Choose a valid item order.");
    return input;
  })
  .handler(async ({ data }) => {
    const access = await readPrivateMeeting(data.meetingId);
    if (access.status !== "ready" || access.meeting.slug !== "sacrament-meeting" ||
      access.meeting.stage === "archived" || access.meeting.cancelled ||
      !hasFeature(access.profile, "sacrament_rabnm") || !hasFeature(access.profile, "sacrament_planning")) {
      return { error: "You can’t reorder Ward Business." };
    }
    const { error } = await access.supabase.rpc("save_ward_business_item_order", {
      p_meeting_id: data.meetingId, p_type: data.section, p_expected: data.expected, p_order: data.order,
    });
    return error ? { error: ["22023", "P0002", "42501", "40001"].includes(error.code) ? error.message : "Could not save the item order." }
      : { success: true };
  });
