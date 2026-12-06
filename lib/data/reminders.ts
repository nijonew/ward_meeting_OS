import { createClient } from "@/lib/supabase/server";
import { readCallingsHeldByPerson, readMyReminders, readReminderById } from "./reminder-read";

export * from "./reminder-rules";
export { parseReminderFormData, type ParsedReminderFields } from "./reminder-form";
export type { HeldCalling } from "./reminder-read";

export async function getMyReminders(personId: string, heldCallingIds: string[]) {
  return readMyReminders(await createClient(), personId, heldCallingIds);
}

export async function getReminderById(id: string) {
  return readReminderById(await createClient(), id);
}

export async function getCallingsHeldByPerson(personId: string) {
  return readCallingsHeldByPerson(await createClient(), personId);
}
