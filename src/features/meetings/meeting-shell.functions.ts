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
  .validator((id: string) => id)
  .handler(async ({ data: id }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    // An id that's the wrong shape (e.g. a stray path segment) can't
    // possibly match a real meeting -- resolved the same way a real,
    // absent id is, not thrown, so this route's own loader can still
    // `notFound()` cleanly instead of a thrown validator error
    // surfacing as an unhandled 500. Querying `meetings` with a
    // malformed uuid would itself throw at the database layer, so this
    // check has to happen before the query, not be left for it to
    // reject naturally.
    if (!isMeetingId(id)) return { status: "missing" } as const;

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
