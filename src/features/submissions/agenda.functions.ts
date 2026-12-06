import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { agendaSubmissionTitle, parseAgendaSubmission } from "@/lib/data/agenda-submission";
import { findOrCreateMeeting } from "@/lib/data/meeting-creation";
import { readVisibleMeetingTypesForUser } from "@/lib/data/meeting-type-permissions";
import { readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";

async function readAgendaSubmissionAccess() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return null;
  const visible = await readVisibleMeetingTypesForUser(supabase, user.id, profile?.features, profile?.personId);
  return { supabase, user, profile, allowed: visible.filter((slug) => slug !== "sacrament-meeting") };
}

export const getAgendaSubmissionOptions = createServerFn({ method: "GET" }).handler(async () => {
  const access = await readAgendaSubmissionAccess();
  if (!access) return { status: "signed-out" } as const;
  if (!access.allowed.length) return { status: "ready", options: [] } as const;
  const { data, error } = await access.supabase.from("meeting_types")
    .select("slug, name").in("slug", access.allowed).order("name");
  if (error) throw new Error("Could not load meeting types.");
  return { status: "ready", options: data } as const;
});

export const submitAgenda = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected an agenda form.");
    return parseAgendaSubmission(form);
  })
  .handler(async ({ data: input }) => {
    const access = await readAgendaSubmissionAccess();
    if (!access) return { error: "Sign in to submit an agenda item." };
    if (input.error) return { error: input.error };
    const { supabase, user, profile, allowed } = access;
    const allowedBySlug = new Map<string, (typeof allowed)[number]>(allowed.map((slug) => [slug, slug]));
    if (input.targets.some(({ slug }) => !allowedBySlug.has(slug))) {
      return { error: "You can only submit agenda items for meetings you attend." };
    }

    const results = await Promise.all(input.targets.map(async (target) => {
      const slug = allowedBySlug.get(target.slug);
      if (!slug) return { target };
      const id = await findOrCreateMeeting(supabase, target.date, slug);
      if (!id) return { target };
      const { data: last, error: orderError } = await supabase.from("agenda_items").select("sort_order")
        .eq("meeting_id", id).order("sort_order", { ascending: false }).limit(1).maybeSingle();
      if (orderError) return { target };

      const { error } = await supabase.from("agenda_items").insert({
        meeting_id: id,
        title: agendaSubmissionTitle(input.description),
        body: input.description,
        time_needed: input.time,
        submitted_by_name: profile?.display_name || user.email || "(not given)",
        submitted_by_email: profile?.email || user.email || "",
        status: "published",
        sort_order: (last?.sort_order ?? 0) + 10,
      });
      return error ? { target } : { id };
    }));
    return {
      meetingIds: results.flatMap(({ id }) => id ? [id] : []),
      failed: results.flatMap(({ target }) => target ? [target] : []),
    };
  });
