import { readClassActivityGrid, type ClassActivityRow } from "@/lib/data/class-activity-grid-read";
import { deleteClassGridActivity, saveClassGrid } from "@/lib/data/class-activity-write";
import * as cadence from "@/lib/data/youth-activity-cadence-service";
import { ACTIVITY_CLASSES, classesForCombinedGroup } from "@/lib/data/class-activities-shared";
import { YM_WEEKLY_TYPES, YW_WEEKLY_TYPES, WEEKLY_ACTIVITY_WEEK_NUMBERS } from "@/lib/data/youth-weekly-activity-constants";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { selectActivitiesForView, type ActivityView } from "@/lib/data/activity-view-data";
import { applyMeetingCancellations } from "@/lib/data/meeting-cancellation-service";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { addYouthActivityCancellation, deleteYouthActivityCancellation, getYouthActivityCancellations, sweepYouthActivityCancellations } from "@/lib/data/youth-activity-cancellation-service";
import { autoGenerateCombinedYouthActivities, fillYouthActivityPlaceholders, generateCombinedYouthActivities, getWeeklyActivityTypes, getYouthActivityRotations, ROTATION_LABELS } from "@/lib/data/youth-activity-schedule-service";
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

async function prepareActivities(supabase: ReturnType<typeof createSessionClient>) {
  await autoGenerateCombinedYouthActivities(supabase);
  await applyMeetingCancellations(supabase);
  await sweepYouthActivityCancellations(supabase);
  await fillYouthActivityPlaceholders(supabase);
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
    if (canManage && input.prepare) await prepareActivities(supabase);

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


export const getYouthActivityManagement = createServerFn({ method: "GET" })
  .validator((input: "rules" | "rotations") => {
    if (input !== "rules" && input !== "rotations") throw new Error("Invalid planning page.");
    return input;
  })
  .handler(async ({ data: input }) => {
    const access = await activitySession();
    if (access.status !== "ready") return { status: access.status } as const;
    if (!access.canManage) return { status: "denied" } as const;
    if (input === "rules") {
      return { status: "rules", rules: await cadence.getYouthActivityScheduleRules(access.supabase) } as const;
    }
    const [rotations, weekly] = await Promise.all([getYouthActivityRotations(access.supabase), getWeeklyActivityTypes(access.supabase)]);
    return { status: "rotations", rotations, weekly, month: Number(getMountainTimeNow().dateIso.slice(5, 7)) } as const;
  });

export const changeYouthActivitySchedule = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected a scheduling form.");
    return form;
  })
  .handler(async ({ data: form }): Promise<{ success?: true; error?: string; created?: number; skippedExisting?: number }> => {
    const access = await activitySession();
    if (access.status !== "ready" || !access.canManage) return { error: "You can’t manage youth activity schedules." };
    const { supabase } = access;

    const action = form.get("action");
    if (action === "generate-rules" || action === "generate-combined") {
      const through = String(form.get("through_date") ?? "");
      const parsed = new Date(`${through}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(through) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== through) {
        return { error: "Choose a valid end date." };
      }
      const result = action === "generate-rules"
        ? await cadence.generateYouthActivitiesFromRules(supabase, through)
        : await generateCombinedYouthActivities(supabase, through);
      return "error" in result ? result : { ...result, success: true };
    }

    if (action === "weekly") {
      const rows = [];
      for (const week of WEEKLY_ACTIVITY_WEEK_NUMBERS) {
        const ym = form.get(`ym_week_${week}`);
        const yw = form.get(`yw_week_${week}`);
        if (!YM_WEEKLY_TYPES.some(({ value }) => value === ym) || !YW_WEEKLY_TYPES.some(({ value }) => value === yw)) {
          return { error: "Choose a valid activity type for every week." };
        }
        rows.push({ youth_group: "YM", week_number: week, activity_type: ym },
          { youth_group: "YW", week_number: week, activity_type: yw });
      }
      const { error } = await supabase.from("youth_weekly_activity_types").upsert(rows, { onConflict: "youth_group,week_number" });
      return error ? { error: "Could not save weekly activity types." } : { success: true };
    }

    if (action === "rotation") {
      const id = form.get("rotation_id");
      if (!isMeetingId(id)) return { error: "Choose a rotation." };
      const { data: rotation, error: lookupError } = await supabase.from("youth_activity_rotations").select("key").eq("id", id).maybeSingle();
      if (lookupError || !rotation || !Object.hasOwn(ROTATION_LABELS, rotation.key)) return { error: "Could not load the rotation." };
      const label = ROTATION_LABELS[rotation.key as keyof typeof ROTATION_LABELS];
      const eligible = classesForCombinedGroup(label) ?? [];
      const rows = Array.from({ length: 12 }, (_, index) => ({
        rotation_id: id, month_of_year: index + 1, group_name: String(form.get(`month_${index + 1}`) ?? "") || null,
      }));
      if (rows.some(({ group_name }) => group_name && !eligible.includes(group_name))) {
        return { error: "Choose classes that attend this rotation." };
      }
      const { error } = await supabase.from("youth_activity_rotation_months").upsert(rows, { onConflict: "rotation_id,month_of_year" });
      return error ? { error: "Could not save the rotation." } : { success: true };
    }

    if (action === "rule-add") return cadence.addYouthActivityScheduleRule(supabase, form);
    const id = form.get("id");
    if (!isMeetingId(id)) return { error: "Choose a schedule rule." };
    if (action === "rule-edit") return cadence.updateYouthActivityScheduleRule(supabase, id, form);
    if (action === "rule-delete") return cadence.deleteYouthActivityScheduleRule(supabase, id);
    if (action === "rule-pause" || action === "rule-resume") return cadence.setYouthActivityScheduleRuleActive(supabase, id, action === "rule-resume");
    return { error: "Choose a schedule action." };
  });


export const getYouthCancellationWindows = createServerFn({ method: "GET" }).handler(async () => {
  const access = await activitySession();
  if (access.status !== "ready") return { status: access.status } as const;
  if (!access.canManage) return { status: "denied" } as const;
  return { status: "ready", windows: await getYouthActivityCancellations(access.supabase) } as const;
});

export const changeYouthCancellationWindow = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected a cancellation form.");
    return form;
  })
  .handler(async ({ data: form }): Promise<{ success?: true; error?: string }> => {
    const access = await activitySession();
    if (access.status !== "ready" || !access.canManage) return { error: "You can’t manage youth activity cancellations." };
    const id = form.get("id");
    if (form.get("action") === "remove" && isMeetingId(id)) return deleteYouthActivityCancellation(access.supabase, id);
    if (form.get("action") !== "add") return { error: "Choose a cancellation action." };

    for (const key of ["start_date", "end_date"]) {
      const value = String(form.get(key) ?? "");
      const date = new Date(`${value}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
        return { error: "Enter a valid date range." };
      }
    }
    if (form.getAll("group_names").some((value) => !ACTIVITY_CLASSES.includes(String(value)))) return { error: "Choose valid classes." };
    const result = await addYouthActivityCancellation(access.supabase, form);
    if ("success" in result) await sweepYouthActivityCancellations(access.supabase);
    return result;
  });


export function classActivitySearch(search: Record<string, unknown>) {
  const date = typeof search.through === "string" ? new Date(`${search.through}T00:00:00Z`) : null;
  const through = typeof search.through === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.through)
    && date && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === search.through ? search.through : undefined;
  return { class: typeof search.class === "string" && search.class ? search.class : undefined, through };
}

export const getClassActivityPlan = createServerFn({ method: "GET" })
  .validator((input: ReturnType<typeof classActivitySearch> & { prepare?: boolean }) => ({ ...classActivitySearch(input), prepare: input.prepare === true }))
  .handler(async ({ data }) => {
    const access = await activitySession();
    if (access.status !== "ready") return { status: access.status } as const;
    if (!access.canManage) return { status: "denied" } as const;
    if (!data.class) return { status: "index" } as const;
    if (!ACTIVITY_CLASSES.includes(data.class)) return { status: "missing" } as const;

    const horizon = new Date(`${getMountainTimeNow().dateIso}T00:00:00Z`);
    horizon.setUTCMonth(horizon.getUTCMonth() + 6);
    const through = data.through ?? horizon.toISOString().slice(0, 10);
    if (data.prepare) await prepareActivities(access.supabase);
    return { status: "ready", rows: await readClassActivityGrid(access.supabase, data.class, through), through, userId: access.userId } as const;
  });

function parseActivityBaseline(input: string): ClassActivityRow[] | null {
  let rows: unknown;
  try { rows = JSON.parse(input); } catch { return null; }
  if (!Array.isArray(rows) || rows.length > 150 || rows.some((row) => !row || typeof row !== "object"
    || !classActivitySearch({ through: row.activityDate }).through
    || (row.activityId !== null && !isMeetingId(row.activityId))
    || typeof row.confirmed !== "boolean"
    || [row.title, row.location, row.developmentCategory, row.planningGroup, row.sourceGroupName].some((value) => typeof value !== "string"))) return null;
  return rows;
}

export const changeClassActivityPlan = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected a class activity form.");
    return form;
  })
  .handler(async ({ data: form }): Promise<{ success?: true; error?: string }> => {
    const access = await activitySession();
    if (access.status !== "ready" || !access.canManage) return { error: "You can’t manage class activities." };
    const className = String(form.get("activity_class") ?? "");
    if (!ACTIVITY_CLASSES.includes(className)) return { error: "Choose a valid class." };
    const id = form.get("activity_id");
    if (form.get("action") === "delete" && isMeetingId(id)) return deleteClassGridActivity(access.supabase, className, id);
    const baseline = parseActivityBaseline(String(form.get("baseline") ?? ""));
    if (form.get("action") !== "save" || !baseline) return { error: "Reload the class schedule before saving." };
    return saveClassGrid(access.supabase, className, form, baseline);
  });
