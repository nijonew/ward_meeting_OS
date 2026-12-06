import type { SupabaseClient } from "@supabase/supabase-js";
import type { Reminder, ReminderWithCalling } from "./reminder-rules";

interface RawReminderRow extends Reminder {
  callings: { name: string } | null;
  revision: string;
}

function mapReminderRow(row: RawReminderRow): ReminderWithCalling {
  const { callings, ...reminder } = row;
  return { ...reminder, calling_name: callings?.name ?? null };
}

/** Every reminder the viewer can see: their own personal ones, plus
 *  every calling reminder for whichever callings they currently hold
 *  (`callings.current_holder_id` is single-valued per row, confirmed
 *  -- a plain equality list, not a membership join). */
export async function readMyReminders(
  supabase: SupabaseClient,
  personId: string,
  heldCallingIds: string[]
): Promise<{ personal: ReminderWithCalling[]; byCalling: ReminderWithCalling[] }> {

  const [personalRes, callingRes] = await Promise.all([
    supabase.from("reminders").select("*, callings(name)").eq("scope", "personal").eq("person_id", personId),
    heldCallingIds.length > 0
      ? supabase.from("reminders").select("*, callings(name)").eq("scope", "calling").in("calling_id", heldCallingIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (personalRes.error || callingRes.error) throw new Error("Could not load reminders.");
  return {
    personal: ((personalRes.data ?? []) as RawReminderRow[]).map(mapReminderRow),
    byCalling: ((callingRes.data ?? []) as RawReminderRow[]).map(mapReminderRow),
  };
}

export async function readReminderById(supabase: SupabaseClient, id: string): Promise<ReminderWithCalling | null> {
  const { data, error } = await supabase.from("reminders").select("*, callings(name)").eq("id", id).maybeSingle();
  if (error) throw new Error("Could not load this reminder.");
  return data ? mapReminderRow(data as RawReminderRow) : null;
}

export interface HeldCalling {
  id: string;
  name: string;
}

/** Every active calling `personId` currently holds -- used both to
 *  resolve which calling reminders a viewer should see, and to offer
 *  as "which calling is this for" when they manage someone else's
 *  calling reminder. */
export async function readCallingsHeldByPerson(supabase: SupabaseClient, personId: string): Promise<HeldCalling[]> {
  const { data, error } = await supabase.from("callings").select("id, name").eq("current_holder_id", personId).eq("active", true);
  if (error) throw new Error("Could not load held callings.");
  return (data ?? []) as HeldCalling[];
}
