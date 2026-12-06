import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { parseReminderFormData } from "@/lib/data/reminder-form";
import { readCallingsHeldByPerson, readMyReminders, readReminderById } from "@/lib/data/reminder-read";
import { canManageReminder, type ReminderStatus } from "@/lib/data/reminder-rules";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";
import { isMeetingId } from "@/src/features/meetings/private-meeting.server";

async function reminderAccess() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return { status: "signed-out" } as const;
  if (!profile?.isLinked || !profile.personId) return { status: "unverified" } as const;
  return { status: "ready", supabase, personId: profile.personId } as const;
}

async function readCallingOptions(supabase: SupabaseClient, current?: { id: string; name: string | null }) {
  const { data, error } = await supabase.from("callings").select("id, name").eq("active", true).order("name");
  if (error) throw new Error("Could not load callings.");
  if (current && !data.some(({ id }) => id === current.id)) {
    return [...data, { id: current.id, name: current.name || "Current calling" }];
  }
  return data;
}

async function readManagedReminder(access: Extract<Awaited<ReturnType<typeof reminderAccess>>, { status: "ready" }>, id: string) {
  const reminder = await readReminderById(access.supabase, id);
  if (!reminder) return null;
  const held = reminder.scope === "calling" ? await readCallingsHeldByPerson(access.supabase, access.personId) : [];
  return canManageReminder(reminder, access.personId, held.map(({ id }) => id)) ? reminder : null;
}

function matchCurrentOwner<T extends { eq: (column: string, value: string) => T; is: (column: string, value: null) => T }>(
  write: T, reminder: NonNullable<Awaited<ReturnType<typeof readManagedReminder>>>,
): T {
  const key = reminder.scope === "calling" ? "calling_id" : "person_id";
  const owner = reminder[key];
  const scoped = write.eq("id", reminder.id).eq("scope", reminder.scope);
  return owner ? scoped.eq(key, owner) : scoped.is(key, null);
}

export const listReminders = createServerFn({ method: "GET" }).handler(async () => {
  const access = await reminderAccess();
  if (access.status !== "ready") return access;
  const held = await readCallingsHeldByPerson(access.supabase, access.personId);
  const rows = await readMyReminders(access.supabase, access.personId, held.map(({ id }) => id));
  return { status: "ready", today: getMountainTimeNow().dateIso, ...rows } as const;
});

export const getReminderForm = createServerFn({ method: "GET" })
  .validator((id?: string) => id)
  .handler(async ({ data: id }) => {
    const access = await reminderAccess();
    if (access.status !== "ready") return access;
    const reminder = isMeetingId(id) ? await readManagedReminder(access, id) : null;
    if (id && !reminder) return { status: "unavailable" } as const;
    const current = reminder?.calling_id ? { id: reminder.calling_id, name: reminder.calling_name } : undefined;
    return { status: "ready", reminder, callings: await readCallingOptions(access.supabase, current) } as const;
  });

type ReminderWriteResult = { success?: true; error?: string; conflict?: true };

export const saveReminder = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected a reminder form.");
    return form;
  })
  .handler(async ({ data: form }): Promise<ReminderWriteResult> => {
    const access = await reminderAccess();
    if (access.status !== "ready") return { error: "A verified account is required to save reminders." };
    const id = form.get("reminder_id");
    if (id !== null && !isMeetingId(id)) return { error: "Invalid reminder." };
    const current = id ? await readManagedReminder(access, id) : null;
    if (id && !current) return { error: "This reminder isn’t available to edit." };
    const revision = form.get("reminder_revision");
    const stale = { error: "This reminder changed since you opened it.", conflict: true } as const;
    if (current && (!isMeetingId(revision) || current.revision !== revision)) return stale;
    const fields = parseReminderFormData(form);
    if ("error" in fields) return fields;

    if (fields.calling_id && fields.calling_id !== current?.calling_id) {
      if (!isMeetingId(fields.calling_id)) return { error: "Choose an active calling." };
      const { data, error } = await access.supabase.from("callings").select("id")
        .eq("id", fields.calling_id).eq("active", true).maybeSingle();
      if (error || !data) return { error: "Choose an active calling." };
    }
    const status = current ? String(form.get("status") ?? current.status) : "active";
    if (status !== "active" && status !== "archived") return { error: "Choose a valid reminder status." };

    const payload = { ...fields, status, person_id: fields.scope === "personal" ? access.personId : null };
    const table = access.supabase.from("reminders");
    const write = current
      ? matchCurrentOwner(table.update(payload), current).eq("revision", current.revision)
      : table.insert({ ...payload, created_by_person_id: access.personId });
    const { data, error } = await write.select("id").maybeSingle();
    if (error) return { error: "Could not save the reminder." };
    if (!data) return current ? stale : { error: "Could not save the reminder." };
    return { success: true };
  });

export const setReminderStatus = createServerFn({ method: "POST" })
  .validator((input: { id: string; status: ReminderStatus }) => {
    if (!isMeetingId(input.id) || (input.status !== "active" && input.status !== "archived")) throw new Error("Invalid reminder status.");
    return input;
  })
  .handler(async ({ data: { id, status } }) => {
    const access = await reminderAccess();
    if (access.status !== "ready") return { error: "A verified account is required to manage reminders." };
    const reminder = await readManagedReminder(access, id);
    if (!reminder) return { error: "This reminder isn’t available to edit." };
    const write = matchCurrentOwner(access.supabase.from("reminders").update({ status }), reminder);
    const { data, error } = await write.select("id").maybeSingle();
    return error || !data ? { error: "Could not update the reminder." } : { success: true };
  });
