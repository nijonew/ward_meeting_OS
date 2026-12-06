import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { applyMeetingCancellations } from "@/lib/data/meeting-cancellation-service";
import { readTeachingGrids } from "@/lib/data/teaching-grid-read";
import { ADULT_TEACHING_CLASSES, readAccessibleClasses, TEACHING_CLASSES } from "@/lib/data/teaching-permissions";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";

export type TeachingPageMode = "youth-view" | "adult-view" | "youth-edit" | "adult-edit";

export function teachingSearch(search: Record<string, unknown>) {
  const value = search.through;
  const parsed = typeof value === "string" ? new Date(`${value}T00:00:00Z`) : null;
  const through = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    parsed && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : undefined;
  return { through, class: typeof search.class === "string" && search.class ? search.class : undefined };
}

async function teachingSession() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  return { supabase, ...await readSessionUser(supabase) };
}

function defaultThrough() {
  const date = new Date(`${getMountainTimeNow().dateIso}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 6);
  return date.toISOString().slice(0, 10);
}

export const getTeachingPage = createServerFn({ method: "GET" })
  .validator((input: { mode: TeachingPageMode; through?: string; class?: string }) => {
    if (!["youth-view", "adult-view", "youth-edit", "adult-edit"].includes(input.mode)) throw new Error("Invalid teaching schedule.");
    return { ...teachingSearch(input), mode: input.mode };
  })
  .handler(async ({ data: input }) => {
    const { supabase, user, profile } = await teachingSession();
    if (!user) return { status: "signed-out" } as const;
    const editing = input.mode.endsWith("-edit");
    if (!editing && !profile?.isLinked) return { status: "unverified" } as const;
    const group = input.mode.startsWith("youth") ? TEACHING_CLASSES : ADULT_TEACHING_CLASSES;
    const accessible = await readAccessibleClasses(supabase, user.id, profile?.features, profile?.personId);
    const canEdit = group.some((name) => accessible.includes(name));
    const classes = editing ? group.filter((name) => accessible.includes(name)) : group;
    const through = input.through ?? defaultThrough();
    if (input.mode === "youth-edit" && input.class && !classes.includes(input.class)) return { status: "denied" } as const;
    const selected = input.mode === "youth-edit" ? (input.class ? [input.class] : []) : classes;
    if (selected.length) await applyMeetingCancellations(supabase);
    const grids = await readTeachingGrids(supabase, through, selected);
    return { status: "ready", classes, grids, through, canEdit, userId: user.id } as const;
  });

type RowValues = { teacher_name: string | null; topic: string | null; notes: string | null; cancelled: boolean; cancellation_note: string | null };
export type TeachingChange = { date: string; expected: RowValues | null; next: RowValues | null };

function validValues(value: RowValues | null) {
  return value === null || (value && typeof value.cancelled === "boolean" &&
    [value.teacher_name, value.topic, value.notes, value.cancellation_note].every((field) => field === null || typeof field === "string"));
}

export const saveTeachingChanges = createServerFn({ method: "POST" })
  .validator((input: { teachingClass: string; changes: TeachingChange[] }) => {
    if (!Array.isArray(input.changes) || input.changes.length > 120 ||
      input.changes.some((row) => !teachingSearch({ through: row.date }).through || !validValues(row.expected) || !validValues(row.next))) {
      throw new Error("Invalid teaching changes.");
    }
    if (new Set(input.changes.map(({ date }) => date)).size !== input.changes.length) throw new Error("Choose each Sunday once.");
    return input;
  })
  .handler(async ({ data: { teachingClass, changes } }): Promise<{ success?: true; error?: string }> => {
    const { supabase, user, profile } = await teachingSession();
    if (!user) return { error: "Sign in to edit teaching schedules." };
    const classes = await readAccessibleClasses(supabase, user.id, profile?.features, profile?.personId);
    if (!classes.includes(teachingClass)) return { error: "You can’t edit that class." };
    if (!changes.length) return { success: true };
    const { error } = await supabase.rpc("save_teaching_schedule", { p_class: teachingClass, p_changes: changes });
    if (error) return { error: ["40001", "22023", "42501"].includes(error.code) ? error.message : "Could not save the teaching schedule." };
    return { success: true };
  });
