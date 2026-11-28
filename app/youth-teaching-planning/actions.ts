"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/supabase/get-session-user";
import { getAccessibleClasses } from "@/lib/data/teaching-assignments";

type SaveGridActionResult = { error?: string; success?: boolean };

/** Grid field names are "<classDate>::teacher"/"<classDate>::topic"/
 *  "<classDate>::cancelled"/"<classDate>::cancellation_note"/
 *  "<classDate>::notes" so one <form> can carry every row's fields at
 *  once, same convention as the Assignment Rotations grid
 *  (parseGridFieldName in app/rotations/actions.ts). ":" never appears
 *  in an ISO date, so this can't collide/misparse. `cancelled`/
 *  `cancellation_note` were added 2026-11-14 for second-hour class
 *  cancellations -- `cancellation_note` has no real input of its own
 *  on this grid (set by the cancellation sweep, see
 *  lib/data/meeting-cancellations.ts), just a hidden field round-
 *  tripping whatever it already was so an unrelated edit elsewhere on
 *  the same submit can't silently clear it. `notes` (2026-11-28) is a
 *  real, user-editable field -- a free-text note shown on the
 *  read-only YM/YW Lessons page too, not just here. */
function parseFieldName(
  name: string
): { classDate: string; field: "teacher" | "topic" | "cancelled" | "cancellation_note" | "notes" } | null {
  const idx = name.indexOf("::");
  if (idx === -1) return null;
  const field = name.slice(idx + 2);
  if (
    field !== "teacher" &&
    field !== "topic" &&
    field !== "cancelled" &&
    field !== "cancellation_note" &&
    field !== "notes"
  )
    return null;
  return { classDate: name.slice(0, idx), field };
}

/**
 * Saves every row on one class's grid in one submit, same "one Save All
 * Changes button" pattern as saveAssignmentGrid (app/rotations/actions.ts)
 * and the same delete-then-insert-if-set approach as every other
 * per-cell save in this app -- a row with neither field filled in just
 * means no row for that date exists.
 *
 * Shared by both Youth Teaching Planning and the Elders Quorum/Relief
 * Society page -- the underlying save mechanism is identical either
 * way; both resolve access through the one unified, calling-based
 * `getAccessibleClasses` (2026-11-14, see that function's own doc
 * comment) rather than branching on adult vs. youth.
 *
 * **Skips unchanged rows, 2026-11-22** -- same bug class fixed in
 * `saveCallingPlanningGrid` (2026-11-21): this grid has no per-row
 * dirty tracking, so every visible Sunday on the page (roughly six
 * months' worth, filled in or not) is resubmitted on every save
 * regardless of whether it was touched. Every submitted date's own
 * current stored row is now fetched once, up front, and a date is only
 * deleted-and-reinserted when its teacher/topic/cancelled/note actually
 * differ from what's already there, with the changed ones written
 * concurrently rather than one at a time.
 */
export async function saveTeachingGrid(_prevState: unknown, formData: FormData): Promise<SaveGridActionResult> {
  const { user, profile } = await getSessionUser();
  if (!user) return { error: "You must be signed in." };

  const className = String(formData.get("class_name") ?? "").trim();
  if (!className) return { error: "Missing class." };

  const accessibleClasses = await getAccessibleClasses(user.id, profile?.features);
  // Re-checks class-level access server-side -- the grid this submits
  // from only ever renders fields for a class the viewer was already
  // confirmed to have access to on the page itself, so a mismatch here
  // can only happen against a forged/direct request, not a legitimate
  // user.
  if (!accessibleClasses.includes(className)) return { error: "Not authorized for that class." };

  const byDate = new Map<
    string,
    { teacher: string; topic: string; cancelled: string; cancellation_note: string; notes: string }
  >();
  for (const [name, value] of formData.entries()) {
    const parsed = parseFieldName(name);
    if (!parsed) continue;
    const entry =
      byDate.get(parsed.classDate) ?? { teacher: "", topic: "", cancelled: "false", cancellation_note: "", notes: "" };
    entry[parsed.field] = String(value).trim();
    byDate.set(parsed.classDate, entry);
  }

  if (byDate.size === 0) return { success: true };

  const supabase = await createClient();

  const dates = Array.from(byDate.keys());
  const { data: existingRows, error: fetchError } = await supabase
    .from("teaching_assignments")
    .select("class_date, teacher_name, topic, cancelled, cancellation_note, notes")
    .eq("class_name", className)
    .in("class_date", dates);
  if (fetchError) return { error: fetchError.message };

  type ExistingRow = {
    class_date: string;
    teacher_name: string | null;
    topic: string | null;
    cancelled: boolean;
    cancellation_note: string | null;
    notes: string | null;
  };
  const existingByDate = new Map(((existingRows ?? []) as ExistingRow[]).map((r) => [r.class_date, r]));

  const changedDates = Array.from(byDate.entries()).filter(
    ([classDate, { teacher, topic, cancelled, cancellation_note, notes }]) => {
      const existing = existingByDate.get(classDate);
      const isCancelled = cancelled === "true";
      if (!existing) return Boolean(teacher || topic || isCancelled || notes);
      return (
        (existing.teacher_name ?? "") !== teacher ||
        (existing.topic ?? "") !== topic ||
        existing.cancelled !== isCancelled ||
        (existing.notes ?? "") !== notes ||
        (isCancelled ? (existing.cancellation_note ?? "") !== cancellation_note : Boolean(existing.cancellation_note))
      );
    }
  );

  if (changedDates.length === 0) return { success: true };

  const writeResults = await Promise.all(
    changedDates.map(async ([classDate, { teacher, topic, cancelled, cancellation_note, notes }]) => {
      const { error: deleteError } = await supabase
        .from("teaching_assignments")
        .delete()
        .eq("class_date", classDate)
        .eq("class_name", className);
      if (deleteError) return { error: deleteError.message };

      const isCancelled = cancelled === "true";
      // A cancelled, or note-only, row with no teacher/topic still
      // needs to be reinserted (2026-11-14 for cancelled; 2026-11-28
      // for notes) -- otherwise saving this grid for any unrelated
      // reason would silently delete the cancellation sweep's own
      // placeholder row, or a lone note, along with it.
      if (teacher || topic || isCancelled || notes) {
        const { error: insertError } = await supabase.from("teaching_assignments").insert({
          class_date: classDate,
          class_name: className,
          teacher_name: teacher || null,
          topic: topic || null,
          cancelled: isCancelled,
          cancellation_note: isCancelled ? cancellation_note || null : null,
          notes: notes || null,
        });
        if (insertError) return { error: insertError.message };
      }
      return { error: null as string | null };
    })
  );
  const writeFailure = writeResults.find((r) => r.error);
  if (writeFailure?.error) return { error: writeFailure.error };

  revalidatePath("/youth-teaching-planning");
  revalidatePath("/adult-teaching-planning");
  revalidatePath("/ym-yw-lessons");
  revalidatePath("/adult-teaching-lessons");
  return { success: true };
}
