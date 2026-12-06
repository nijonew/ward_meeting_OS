import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import {
  readCallingOptions, readCallingPlanningRows, readCallingStatusOptions, readOpenCallingIds,
} from "@/lib/data/calling-planning-read";
import { DEFAULT_CALLING_STATUSES, DEFAULT_RELEASE_STATUSES } from "@/lib/data/calling-planning-shared";
import * as writes from "@/lib/data/calling-planning-write";
import { readActivePeople } from "@/lib/data/people-read";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { isMeetingId } from "@/src/features/meetings/private-meeting.server";
import { createSessionClient } from "@/src/supabase.server";

async function planningAccess() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return { status: "signed-out" } as const;
  if (!hasFeature(profile, "calling_planning")) return { status: "forbidden" } as const;
  return { status: "ready", supabase, userId: user.id, canSeeRoster: hasFeature(profile, "callings_roster") } as const;
}

async function readUpcomingSacramentMeetings(supabase: Awaited<ReturnType<typeof createSessionClient>>, today: string) {
  const { data, error } = await supabase.from("meetings").select("id, date, meeting_types!inner(slug)")
    .eq("meeting_types.slug", "sacrament-meeting").eq("cancelled", false).neq("stage", "archived")
    .gte("date", today).order("date").limit(24);
  if (error) throw new Error("Could not load upcoming Sacrament Meetings.");
  return data.map(({ id, date }) => ({ id: id as string, date: date as string }));
}

export const getCallingPlanningOptions = createServerFn({ method: "GET" }).handler(async () => {
  const access = await planningAccess();
  if (access.status !== "ready") return access;
  const { supabase, userId, canSeeRoster } = access;
  const today = getMountainTimeNow().dateIso;
  const [callingOptions, people, meetings, callingStatusOptions, releaseStatusOptions] = await Promise.all([
    readCallingOptions(supabase),
    readActivePeople(supabase),
    readUpcomingSacramentMeetings(supabase, today),
    readCallingStatusOptions(supabase, "calling_planning.calling_status", DEFAULT_CALLING_STATUSES),
    readCallingStatusOptions(supabase, "calling_planning.release_status", DEFAULT_RELEASE_STATUSES),
  ]);
  return {
    status: "ready", callingOptions, people, callingStatusOptions, releaseStatusOptions, userId, canSeeRoster,
    meetings, today,
  } as const;
});

export const getCallingPlanningRows = createServerFn({ method: "GET" })
  .validator((id?: string) => {
    if (id !== undefined && !isMeetingId(id)) throw new Error("Invalid calling.");
    return id;
  })
  .handler(async ({ data }) => {
    const access = await planningAccess();
    if (access.status !== "ready") return [];
    return readCallingPlanningRows(access.supabase, data);
  });

export const getOpenCallingIds = createServerFn({ method: "GET" })
  .validator((ids: string[]) => {
    if (!Array.isArray(ids) || !ids.every(isMeetingId)) throw new Error("Invalid callings.");
    return ids;
  })
  .handler(async ({ data }) => {
    const access = await planningAccess();
    if (access.status !== "ready") return [];
    return readOpenCallingIds(access.supabase, data);
  });

function validateForm(form: FormData) {
  if (!(form instanceof FormData)) throw new Error("Invalid calling change.");
  return form;
}

export const addCallingChange = createServerFn({ method: "POST" }).validator(validateForm).handler(async ({ data }) => {
  const access = await planningAccess();
  if (access.status !== "ready") return { error: "Your account cannot manage calling planning." };
  return writes.createCallingPlanningEntry(access.supabase, data);
});

export const duplicateCallingChange = createServerFn({ method: "POST" }).validator(validateForm).handler(async ({ data }) => {
  const access = await planningAccess();
  if (access.status !== "ready") return { error: "Your account cannot manage calling planning." };
  return writes.duplicateCallingPlanningEntry(access.supabase, data);
});

export const saveCallingChanges = createServerFn({ method: "POST" }).validator(validateForm).handler(async ({ data }) => {
  const access = await planningAccess();
  if (access.status !== "ready") return { error: "Your account cannot manage calling planning." };
  return writes.saveCallingPlanningGrid(access.supabase, data);
});

export const deleteCallingChange = createServerFn({ method: "POST" })
  .validator((id: string) => {
    if (!isMeetingId(id)) throw new Error("Invalid calling change.");
    return id;
  })
  .handler(async ({ data }) => {
    const access = await planningAccess();
    if (access.status !== "ready") return { error: "Your account cannot manage calling planning." };
    return writes.deleteCallingPlanningEntry(access.supabase, data);
  });

export const announceCallingChange = createServerFn({ method: "POST" }).validator(validateForm).handler(async ({ data }) => {
  const access = await planningAccess();
  if (access.status !== "ready") return { error: "Your account cannot manage calling planning.", success: false };
  const id = data.get("planning_id");
  if (!isMeetingId(id) || !isMeetingId(data.get("meeting_id"))) return { error: "Choose an upcoming Sacrament Meeting.", success: false };
  return writes.pushCallingToSacramentMeeting(access.supabase, id, data);
});
