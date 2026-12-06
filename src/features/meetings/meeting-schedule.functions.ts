import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { generateScheduledMeetings, readScheduleRules } from "@/lib/data/meeting-schedule-service";
import { removeMeetingScheduleRule, saveMeetingScheduleRule, setMeetingScheduleRuleActive } from "@/lib/data/meeting-schedule-write";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";
import { isMeetingId } from "./private-meeting.server";

async function meetingScheduleAccess() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return { status: "signed-out" } as const;
  if (!hasFeature(profile, "meeting_schedule")) return { status: "denied" } as const;
  return { status: "ready", supabase } as const;
}

export const getMeetingSchedule = createServerFn({ method: "GET" }).handler(async () => {
  const access = await meetingScheduleAccess();
  if (access.status !== "ready") return access;
  const [rules, types] = await Promise.all([
    readScheduleRules(access.supabase, { strict: true }),
    access.supabase.from("meeting_types").select("slug, name").order("name"),
  ]);
  if (types.error) throw new Error("Could not load meeting types.");
  return { status: "ready", rules, meetingTypes: types.data } as const;
});

export const changeMeetingSchedule = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected a schedule form.");
    return form;
  })
  .handler(async ({ data: form }) => {
    const access = await meetingScheduleAccess();
    if (access.status !== "ready") return { error: "You can’t manage the meeting schedule." };

    const id = form.get("rule_id");
    const action = form.get("action");
    if (action === "add") return saveMeetingScheduleRule(access.supabase, form);
    if (!isMeetingId(id)) return { error: "Choose a meeting rule." };
    if (action === "edit") return saveMeetingScheduleRule(access.supabase, form, id);
    if (action === "delete") return removeMeetingScheduleRule(access.supabase, id);
    if (action === "pause" || action === "resume") return setMeetingScheduleRuleActive(access.supabase, id, action === "resume");
    return { error: "Choose a schedule action." };
  });

export const runMeetingGeneration = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected a generation form.");
    return String(form.get("through_date") ?? "");
  })
  .handler(async ({ data: date }) => {
    const access = await meetingScheduleAccess();
    if (access.status !== "ready") return { error: "You can’t manage the meeting schedule." };

    const parsed = new Date(`${date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      return { error: "Choose a valid end date." };
    }
    return generateScheduledMeetings(access.supabase, date);
  });
