import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { selectActivitiesForView, type ActivityView } from "@/lib/data/activity-view-data";
import { applyMeetingCancellations } from "@/lib/data/meeting-cancellation-service";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { sweepYouthActivityCancellations } from "@/lib/data/youth-activity-cancellation-service";
import { autoGenerateCombinedYouthActivities, fillYouthActivityPlaceholders } from "@/lib/data/youth-activity-schedule-service";
import { YOUTH_ACTIVITY_GROUPS } from "@/lib/data/youth-activity-constants";
import { addYouthActivity, deleteYouthActivity, pushCombinedActivityToClasses, saveActivityGrid } from "@/lib/data/youth-activity-write";
import { readSessionUser, hasFeature } from "@/lib/supabase/session-user";
import { isMeetingId } from "@/src/features/meetings/private-meeting.server";
import { createSessionClient } from "@/src/supabase.server";

export function youthActivitySearch(search: Record<string, unknown>) {
  return { readonly: search.readonly === "1" || search.readonly === 1 ? 1 as const : undefined };
}

async function activitySession() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return { status: "signed-out" } as const;
  if (!profile?.isLinked) return { status: "unverified" } as const;
  return { status: "ready", supabase, userId: user.id, canManage: hasFeature(profile, "youth_activity_planning") } as const;
}

export const getYouthActivityAccess = createServerFn({ method: "GET" }).handler(async () => {
  const access = await activitySession();
  return access.status === "ready" ? { status: "ready", canManage: access.canManage } as const : access;
});

export const getYouthActivityView = createServerFn({ method: "GET" })
  .validator((input: { view: ActivityView; readonly?: boolean; prepare?: boolean }) => {
    if (!["upcoming", "combined-ym", "combined-yw", "combined-ym-yw"].includes(input.view)) throw new Error("Invalid activity view.");
    return input;
  })
  .handler(async ({ data: input }) => {
    const access = await activitySession();
    if (access.status !== "ready") return access;
    const { supabase } = access;
    const canManage = access.canManage && !input.readonly;
    if (canManage && input.prepare) {
      await autoGenerateCombinedYouthActivities(supabase);
      await applyMeetingCancellations(supabase);
      await sweepYouthActivityCancellations(supabase);
      await fillYouthActivityPlaceholders(supabase);
    }

    const today = getMountainTimeNow().dateIso;
    let query = supabase.from("youth_activities")
      .select("id, activity_date, activity_time, title, group_name, planning_group, location, development_category, youth_lead, advisor_lead, notes, status, confirmed, cancelled, cancellation_note")
      .gte("activity_date", today).order("activity_date");
    if (!canManage) query = query.eq("status", "published");
    const { data, error } = await query;
    if (error) throw new Error("Could not load youth activities.");
    return { status: "ready", rows: selectActivitiesForView(data, input.view, today), userId: access.userId, canManage } as const;
  });

export const changeYouthActivity = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected an activity form.");
    return form;
  })
  .handler(async ({ data: form }) => {
    const access = await activitySession();
    if (access.status !== "ready" || !access.canManage) return { error: "You can’t manage youth activities." };
    const { supabase } = access;
    const action = form.get("action");
    if (action === "save") return saveActivityGrid(supabase, form);
    if (action === "add") {
      const date = String(form.get("activity_date") ?? "");
      const parsed = new Date(`${date}T00:00:00Z`);
      const group = form.get("group_name");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
        return { error: "Choose a valid activity date." };
      }
      if (!YOUTH_ACTIVITY_GROUPS.some(({ value }) => value === group)) return { error: "Choose a valid group." };
      return addYouthActivity(supabase, form);
    }
    const id = form.get("id");
    if (!isMeetingId(id)) return { error: "Choose an activity." };
    if (action === "push") return pushCombinedActivityToClasses(supabase, id);
    if (action === "delete") return deleteYouthActivity(supabase, id);
    return { error: "Choose a valid activity action." };
  });
