import { PublicProgram } from "@/components/meetings/PublicProgram";
import { getPublicSacramentView, getPublicSacramentViewCached } from "@/lib/data/public-view";
import { getMeetingById, getNextTwoSacramentMeetingIds } from "@/lib/data/meetings";
import { getSacramentPlanningData } from "@/lib/data/sacrament-planning";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { publicProgramAccess } from "@/lib/data/public-program-access";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";

export default async function PublicViewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: meetingId } = await params;

  const [{ profile }, meeting] = await Promise.all([getSessionUser(), getMeetingById(meetingId)]);
  if (!meeting || meeting.meetingType !== "sacrament-meeting") {
    return <p className="text-ink-muted">Could not load this meeting.</p>;
  }

  const { dateIso, hour } = getMountainTimeNow();
  const access = publicProgramAccess({
    cancelled: meeting.cancelled,
    stage: meeting.stage,
    date: meeting.date,
    today: dateIso,
    hour,
    canPlan: hasFeature(profile, "sacrament_planning"),
    canPreview: hasFeature(profile, "sacrament_program_view"),
  });

  if (access === "cancelled") {
    return <p className="text-ink-muted">{meeting.cancellationNote
      ? `This meeting has been cancelled for ${meeting.cancellationNote}.`
      : "This meeting has been cancelled."}</p>;
  }

  if (access === "unavailable") {
    return <p className="text-ink-muted">This program isn&rsquo;t available right now.</p>;
  }

  if (access === "check-preview") {
    const [planningData, nextTwoIds] = await Promise.all([
      getSacramentPlanningData(meetingId),
      getNextTwoSacramentMeetingIds(),
    ]);
    if (!planningData.planning?.ready_for_public && !nextTwoIds.has(meetingId)) {
      return <p className="text-ink-muted">This program isn&rsquo;t available right now.</p>;
    }
  }

  const view = access === "planner"
    ? await getPublicSacramentView(meetingId)
    : await getPublicSacramentViewCached(meetingId);

  if (!view) {
    return <p className="text-ink-muted">Could not load this meeting.</p>;
  }

  return <PublicProgram view={view} />;
}
