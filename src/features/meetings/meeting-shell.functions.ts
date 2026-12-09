import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { readAdjacentMeetingIds, readMeetingById } from "@/lib/data/meeting-directory";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";
import { isMeetingId } from "./private-meeting.server";

/**
 * Shared shell data for a meeting page (week-to-week nav + the
 * Planning/Conducting/Public tab strip) -- deliberately does NOT
 * require sign-in (the public program page has to work with no
 * session at all). `showNav` is false only for a Sacrament Meeting
 * viewer who can neither plan nor conduct it -- they can only ever
 * reach the bare public program, so there's nothing meaningful to
 * browse or switch to from there; every other viewer/meeting-type
 * combination shows both.
 */
export const getMeetingShell = createServerFn({ method: "GET" })
  .validator((id: string) => {
    if (!isMeetingId(id)) throw new Error("Invalid meeting.");
    return id;
  })
  .handler(async ({ data: id }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const supabase = createSessionClient();
    const [{ profile }, meeting] = await Promise.all([
      readSessionUser(supabase),
      readMeetingById(supabase, id),
    ]);
    if (!meeting) return { status: "missing" } as const;

    const showNav = meeting.meetingType !== "sacrament-meeting"
      || hasFeature(profile, "sacrament_planning")
      || hasFeature(profile, "sacrament_conducting");
    const adjacent = showNav
      ? await readAdjacentMeetingIds(supabase, meeting.meetingType, meeting.date)
      : { previous: null, next: null };

    return { status: "ready", meetingType: meeting.meetingType, showNav, adjacent } as const;
  });
