import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import {
  addWardEventScheduleRule, deleteWardEventScheduleRule, generateWardEventsFromRules,
  getWardEventScheduleRules, setWardEventScheduleRuleActive, updateWardEventScheduleRule,
} from "@/lib/data/ward-event-schedule-service";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { isMeetingId } from "@/src/features/meetings/private-meeting.server";
import { createSessionClient } from "@/src/supabase.server";

export function eventSearch(search: Record<string, unknown>) {
  return { view: search.view === "youth" || search.view === "ward" ? search.view : "both" } as { view: "youth" | "ward" | "both" };
}

async function eventSession() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { profile } = await readSessionUser(supabase);
  return { supabase, canManage: hasFeature(profile, "ward_event_planning"), verified: Boolean(profile?.isLinked) };
}

async function wardEvents(supabase: SupabaseClient, canManage: boolean) {
  let query = supabase.from("ward_events").select("id, event_date, event_time, title, location, notes, status").order("event_date").order("event_time");
  if (!canManage) query = query.eq("status", "published");
  const { data, error } = await query;
  if (error) throw new Error("Could not load ward events.");
  return data;
}

export const getWardEventWorkspace = createServerFn({ method: "GET" }).handler(async () => {
  const { supabase, canManage } = await eventSession();
  const [events, rules] = await Promise.all([wardEvents(supabase, canManage), canManage ? getWardEventScheduleRules(supabase) : []]);
  return { events, rules, canManage };
});

export const getScheduledEvents = createServerFn({ method: "GET" })
  .validator(eventSearch)
  .handler(async ({ data: { view } }) => {
    const { supabase, canManage, verified } = await eventSession();
    const [ward, youth] = await Promise.all([
      view !== "youth" ? wardEvents(supabase, false) : [],
      view !== "ward" && verified ? supabase.from("youth_activities")
        .select("id, activity_date, activity_time, title, group_name, planning_group, cancelled, cancellation_note")
        .eq("status", "published").order("activity_date") : null,
    ]);
    if (youth?.error) throw new Error("Could not load youth events.");
    return {
      canManage, verified,
      events: [
        ...ward.map((item) => ({ key: `ward-${item.id}`, kind: "Ward", title: item.title, date: item.event_date,
          time: item.event_time, detail: item.location, cancelled: false, reason: null })),
        ...(youth?.data ?? []).map((item) => ({ key: `youth-${item.id}`, kind: "Youth", title: item.title, date: item.activity_date,
          time: item.activity_time, detail: item.planning_group ? `${item.group_name} · planned by ${item.planning_group}` : item.group_name,
          cancelled: item.cancelled, reason: item.cancellation_note })),
      ].sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? ""))),
    };
  });

function validDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const changeWardEvent = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected an event form.");
    return form;
  })
  .handler(async ({ data: form }): Promise<{ success?: true; error?: string; created?: number; skippedExisting?: number }> => {
    const { supabase, canManage } = await eventSession();
    if (!canManage) return { error: "You can’t manage ward events." };
    const action = form.get("action");
    const id = form.get("id");
    if (action === "generate") {
      const through = String(form.get("through_date") ?? "");
      return validDate(through) ? generateWardEventsFromRules(supabase, through) : { error: "Choose a valid end date." };
    }
    if (action === "rule-add") return addWardEventScheduleRule(supabase, form);
    if (action === "add") {
      const event_date = String(form.get("event_date") ?? "");
      const event_time = String(form.get("event_time") ?? "");
      const title = String(form.get("title") ?? "").trim();
      if (!validDate(event_date) || !title) return { error: "Enter a valid date and title." };
      if (event_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(event_time)) return { error: "Enter a valid event time." };
      const { error } = await supabase.from("ward_events").insert({
        event_date, event_time: event_time || null, title, status: "published",
        location: String(form.get("location") ?? "").trim() || null,
        notes: String(form.get("notes") ?? "").trim() || null,
      });
      return error ? { error: "Could not add the event." } : { success: true };
    }
    if (!isMeetingId(id)) return { error: "Choose a valid event or rule." };
    if (action === "rule-edit") return updateWardEventScheduleRule(supabase, id, form);
    if (action === "rule-delete") return deleteWardEventScheduleRule(supabase, id);
    if (action === "rule-pause" || action === "rule-resume") return setWardEventScheduleRuleActive(supabase, id, action === "rule-resume");
    if (action !== "delete" && action !== "draft" && action !== "published") return { error: "Choose an event action." };
    const table = supabase.from("ward_events");
    const query = action === "delete" ? table.delete() : table.update({ status: action });
    const { data, error } = await query.eq("id", id).select("id").maybeSingle();
    return error || !data ? { error: "Could not update the event." } : { success: true };
  });
