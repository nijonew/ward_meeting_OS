import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { readTitlePrefixesForAssignments } from "@/lib/data/person-display-data";
import { publicProgramAccess } from "@/lib/data/public-program-access";
import { assembleView, fetchRawSacramentData } from "@/lib/data/public-program-data";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { createPublicClient, createSessionClient } from "@/src/supabase.server";

export const getPublicProgram = createServerFn({ method: "GET" })
  .validator((id: string) => /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id) ? id : null)
  .handler(async ({ data: meetingId }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (!meetingId) return { status: "missing" } as const;

    const session = createSessionClient();
    const [account, meetingResult] = await Promise.all([
      readSessionUser(session),
      session.from("meetings")
        .select("date, stage, cancelled, cancellation_note, meeting_types!inner(name)")
        .eq("id", meetingId)
        .eq("meeting_types.slug", "sacrament-meeting")
        .maybeSingle(),
    ]);
    if (meetingResult.error) throw new Error("Could not load this meeting.");
    const meeting = meetingResult.data;
    if (!meeting) return { status: "missing" } as const;
    const relation: { name: string } | { name: string }[] | null = meeting.meeting_types;
    const meetingType = Array.isArray(relation) ? relation[0] : relation;
    const title = meetingType?.name ?? "Sacrament Meeting";
    const date = meeting.date as string;
    const { dateIso, hour } = getMountainTimeNow();
    const access = publicProgramAccess({
      cancelled: Boolean(meeting.cancelled),
      stage: meeting.stage,
      date,
      today: dateIso,
      hour,
      canPlan: hasFeature(account.profile, "sacrament_planning"),
      canPreview: hasFeature(account.profile, "sacrament_program_view"),
    });

    if (access === "cancelled") {
      return { status: "cancelled", title, date, reason: meeting.cancellation_note as string | null } as const;
    }
    if (access === "unavailable") return { status: "unavailable" } as const;
    if (access === "check-preview") {
      const [planning, upcoming] = await Promise.all([
        session.from("sacrament_planning").select("ready_for_public").eq("meeting_id", meetingId).maybeSingle(),
        session.from("meetings").select("id, meeting_types!inner(slug)")
          .eq("meeting_types.slug", "sacrament-meeting")
          .gte("date", dateIso).eq("cancelled", false).neq("stage", "archived")
          .order("date").limit(2),
      ]);
      if (planning.error || upcoming.error) throw new Error("Could not check program availability.");
      if (!planning.data?.ready_for_public && !upcoming.data?.some((row) => row.id === meetingId)) {
        return { status: "unavailable" } as const;
      }
    }

    const publicClient = createPublicClient();
    const programClient = access === "planner" ? session : publicClient;
    const [raw, items, hymns] = await Promise.all([
      fetchRawSacramentData(meetingId, programClient),
      programClient.from("sacrament_program_items").select("id, item_key, sort_order")
        .eq("meeting_id", meetingId).order("sort_order"),
      publicClient.from("hymnal_songs").select("songbook, number, title, url"),
    ]);
    if (items.error || hymns.error) throw new Error("Could not load the Sacrament Meeting program.");

    const titlePairs = raw.assignments.flatMap((assignment) => assignment.assigned_to_id
      ? [{ elementKey: assignment.role, personId: assignment.assigned_to_id }] : []);
    const prefixes = await readTitlePrefixesForAssignments(programClient, "sacrament-meeting", titlePairs, true);
    const orderedItems = (items.data ?? []).map((row) => ({ id: row.id, itemKey: row.item_key, sortOrder: row.sort_order }));
    return { status: "ready", view: assembleView({ title, date }, raw, orderedItems, hymns.data ?? [], prefixes) } as const;
  });

export const getHomePublicProgram = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const { dateIso, hour } = getMountainTimeNow();
  const session = createSessionClient();

  if (hour >= 6) {
    const { data } = await session.from("meetings").select("id, meeting_types!inner(slug)")
      .eq("meeting_types.slug", "sacrament-meeting")
      .eq("date", dateIso).neq("stage", "archived").limit(1).maybeSingle();
    if (data) return data.id as string;
  }

  const { profile } = await readSessionUser(session);
  if (!hasFeature(profile, "sacrament_program_view")) return null;

  const { data } = await session.from("meetings").select("id, meeting_types!inner(slug)")
    .eq("meeting_types.slug", "sacrament-meeting")
    .gte("date", dateIso).eq("cancelled", false).neq("stage", "archived")
    .order("date").limit(1).maybeSingle();
  return (data?.id as string | undefined) ?? null;
});
