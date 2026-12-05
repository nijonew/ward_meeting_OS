"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/supabase/get-session-user";
import {
  parseReminderFormData,
  getReminderById,
  getCallingsHeldByPerson,
  canManageReminder,
  type ReminderWithCalling,
} from "@/lib/data/reminders";

type ActionResult = { success: true } | { error: string };

function revalidate(id?: string) {
  revalidatePath("/reminders");
  if (id) revalidatePath(`/reminders/${id}/edit`);
}

/** Re-checks the viewer can actually manage this specific reminder --
 *  its own personal owner, or (for a calling reminder) whoever created
 *  it or currently holds that calling. See `canManageReminder`'s own
 *  doc comment (lib/data/reminders.ts) for why this is app-code-gated,
 *  not RLS-gated. */
async function requireManageReminder(
  id: string
): Promise<{ ok: true; reminder: ReminderWithCalling } | { ok: false; error: string }> {
  const { profile } = await getSessionUser();
  if (!profile?.personId) return { ok: false, error: "Not authorized." };

  const reminder = await getReminderById(id);
  if (!reminder) return { ok: false, error: "That reminder no longer exists." };

  const heldCallingIds =
    reminder.scope === "calling" ? (await getCallingsHeldByPerson(profile.personId)).map((c) => c.id) : [];
  if (!canManageReminder(reminder, profile.personId, heldCallingIds)) return { ok: false, error: "Not authorized." };

  return { ok: true, reminder };
}

/**
 * Edits an existing reminder -- mirrors `updateAnnouncement`'s own
 * shape (`app/announcements/actions.ts`): same `parseReminderFormData`
 * the create path uses, so the two can't drift on how a field is
 * read/validated.
 */
export async function updateReminder(id: string, formData: FormData): Promise<ActionResult> {
  const checked = await requireManageReminder(id);
  if (!checked.ok) return { error: checked.error };

  const parsed = parseReminderFormData(formData);
  if ("error" in parsed) return parsed;

  const status = String(formData.get("status") ?? "active");
  const supabase = await createClient();
  const { error } = await supabase.from("reminders").update({ ...parsed, status }).eq("id", id);
  if (error) return { error: error.message };

  revalidate(id);
  return { success: true };
}

/** Archive/unarchive -- same "shown, not hidden, reversible by
 *  default" convention as cancellations/youth activities elsewhere in
 *  this app, not a permanent delete (Table Admin's own raw grid
 *  covers that rarer case). */
export async function archiveReminder(id: string): Promise<ActionResult> {
  const checked = await requireManageReminder(id);
  if (!checked.ok) return { error: checked.error };

  const supabase = await createClient();
  const { error } = await supabase.from("reminders").update({ status: "archived" }).eq("id", id);
  if (error) return { error: error.message };

  revalidate();
  return { success: true };
}

export async function unarchiveReminder(id: string): Promise<ActionResult> {
  const checked = await requireManageReminder(id);
  if (!checked.ok) return { error: checked.error };

  const supabase = await createClient();
  const { error } = await supabase.from("reminders").update({ status: "active" }).eq("id", id);
  if (error) return { error: error.message };

  revalidate();
  return { success: true };
}
