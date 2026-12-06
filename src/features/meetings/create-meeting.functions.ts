import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { initializePlannedMeeting } from "@/lib/data/meeting-creation";
import { allMeetingFeatures, meetingFeature } from "@/lib/data/meeting-features";
import { SPECIAL_FORMATS } from "@/lib/data/sacrament-constants";
import { hasAnyFeature, hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { MEETING_TYPE_LABELS, type MeetingTypeSlug } from "@/lib/types";
import { createSessionClient } from "@/src/supabase.server";
import { isMeetingId } from "./private-meeting.server";

async function creationSession() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  return { supabase, ...await readSessionUser(supabase) };
}

function canCreateType(profile: Awaited<ReturnType<typeof readSessionUser>>["profile"], slug: string) {
  return Object.hasOwn(MEETING_TYPE_LABELS, slug) && hasFeature(profile, meetingFeature(slug as MeetingTypeSlug, "planning"));
}

export const getMeetingCreationOptions = createServerFn({ method: "GET" }).handler(async () => {
  const { supabase, user, profile } = await creationSession();
  if (!user) return { status: "signed-out" } as const;
  if (!hasAnyFeature(profile, allMeetingFeatures("planning"))) return { status: "ready", types: [] } as const;
  const { data, error } = await supabase.from("meeting_types").select("id, slug, name").order("name");
  if (error) throw new Error("Could not load meeting types.");
  return { status: "ready", types: data.filter(({ slug }) => canCreateType(profile, slug)) } as const;
});

type CreateMeetingResult = { id?: string; error?: string; existingId?: string };

export const createPlannedMeeting = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected a meeting form.");
    const typeId = form.get("meeting_type_id");
    const date = String(form.get("date") ?? "");
    const time = String(form.get("time_of_day") ?? "");
    const minutes = String(form.get("duration_minutes") ?? "");
    const format = String(form.get("special_format") ?? "standard");
    const parsedDate = new Date(`${date}T00:00:00Z`);
    if (!isMeetingId(typeId) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsedDate.getTime())
      || parsedDate.toISOString().slice(0, 10) !== date) return { error: "Choose a meeting type and a valid date." } as const;
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { error: "Enter a valid time." } as const;
    const duration = minutes === "" ? null : Number(minutes);
    if (duration !== null && (!Number.isInteger(duration) || duration < 5 || duration > 1440 || duration % 5 !== 0)) {
      return { error: "Enter a duration between 5 and 1440 minutes in 5-minute increments." } as const;
    }
    return { typeId, date, time: time || null, duration, format };
  })
  .handler(async ({ data: input }): Promise<CreateMeetingResult> => {
    const { supabase, user, profile } = await creationSession();
    if (!user) return { error: "Sign in to create a meeting." };
    if (input.error) return { error: input.error };
    const { data: type } = await supabase.from("meeting_types").select("slug").eq("id", input.typeId).maybeSingle();
    if (!type || !canCreateType(profile, type.slug)) return { error: "You can’t create this meeting type." };
    if (type.slug === "sacrament-meeting" && !SPECIAL_FORMATS.some(({ value }) => value === input.format)) {
      return { error: "Choose a valid meeting format." };
    }

    const lookup = () => supabase.from("meetings").select("id")
      .eq("meeting_type_id", input.typeId).eq("date", input.date).maybeSingle();
    const alreadyExists = (id: string) => ({
      error: "A meeting of this type already exists on this date.",
      existingId: id,
    });
    const { data: existing, error: lookupError } = await lookup();
    if (lookupError) return { error: "Could not check for an existing meeting." };
    if (existing) return alreadyExists(existing.id);

    const { data: meeting, error } = await supabase.from("meetings").insert({
      meeting_type_id: input.typeId, date: input.date, stage: "planning",
      time_of_day: input.time, duration_minutes: input.duration,
    }).select("id").single();
    if (error?.code === "23505") {
      const { data: winner } = await lookup();
      if (winner) return alreadyExists(winner.id);
    }
    if (error || !meeting) return { error: "Could not create the meeting." };

    await initializePlannedMeeting(supabase, meeting.id, input.typeId, type.slug, input.format);
    return { id: meeting.id as string };
  });
