import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { readActivePeople } from "@/lib/data/people-read";
import { DUE_CATEGORIES, readDueFlags, readSpeakerPrayerHistory, readSpeakingPrayingNotes, type DueCategory } from "@/lib/data/speaker-prayer-history-read";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";
import { isMeetingId } from "@/src/features/meetings/private-meeting.server";

async function historyAccess() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return { status: "signed-out" } as const;
  if (!hasFeature(profile, "speaker_prayer_history")) return { status: "denied" } as const;
  return { status: "ready", supabase } as const;
}

export const getHistoryAccess = createServerFn({ method: "GET" }).handler(async () => {
  const { status } = await historyAccess();
  return status;
});

export const getAssignmentHistory = createServerFn({ method: "GET" }).handler(async () => {
  const access = await historyAccess();
  if (access.status !== "ready") return access;
  const [entries, people, notes, due] = await Promise.all([
    readSpeakerPrayerHistory(access.supabase), readActivePeople(access.supabase),
    readSpeakingPrayingNotes(access.supabase), readDueFlags(access.supabase),
  ]);
  return { status: "ready", entries, people, notes: [...notes], due: [...due] } as const;
});

export type HistoryChange = { action: "add"; personId: string; date: string; role: "speaker" | "prayer"; notes: string }
  | { action: "remove"; entryId: string }
  | { action: "due"; personId: string; category: DueCategory; checked: boolean };

export const changeAssignmentHistory = createServerFn({ method: "POST" })
  .validator((change: HistoryChange) => {
    if (change.action === "remove" && isMeetingId(change.entryId)) return change;
    if (change.action === "due" && isMeetingId(change.personId) && DUE_CATEGORIES.includes(change.category)
      && typeof change.checked === "boolean") return change;
    if (change.action === "add" && isMeetingId(change.personId) && typeof change.date === "string"
      && ["speaker", "prayer"].includes(change.role) && typeof change.notes === "string") return change;
    throw new Error("Invalid history update.");
  })
  .handler(async ({ data: change }): Promise<{ success?: true; error?: string }> => {
    const access = await historyAccess();
    if (access.status !== "ready") return { error: "You don’t have access to change assignment history." };
    const { supabase } = access;
    if (change.action === "remove") {
      const { error } = await supabase.from("speaker_prayer_history_import").delete().eq("id", change.entryId);
      return error ? { error: "Could not remove the history entry." } : { success: true };
    }
    if (change.action === "due") {
      const table = supabase.from("speaker_prayer_due_list");
      const { error } = change.checked
        ? await table.upsert({ person_id: change.personId, category: change.category }, { onConflict: "person_id,category", ignoreDuplicates: true })
        : await table.delete().eq("person_id", change.personId).eq("category", change.category);
      return error ? { error: "Could not update the due list." } : { success: true };
    }
    const date = new Date(`${change.date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(change.date) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== change.date) {
      return { error: "Choose a valid date." };
    }

    const { error } = await supabase.from("speaker_prayer_history_import").insert({
      person_id: change.personId, role: change.role, occurred_on: change.date, notes: change.notes.trim() || null, source: "manual",
    });
    return error ? { error: "Could not add the history entry." } : { success: true };
  });
