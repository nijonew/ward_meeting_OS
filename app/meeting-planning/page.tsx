import { redirect } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { Tile, TileGrid } from "@/components/Tile";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";

/**
 * Hub page for the landing page's "Meeting Planning" Administration
 * tile (2026-09-09, the user's own request): "make meeting schedule,
 * meeting cancellations, assignment rotations subtiles after clicking
 * on meeting planning, plus a meeting agendas tile that handles the
 * previous meeting planning content." Before this, "Meeting Planning"
 * linked straight to /dashboard (the full create/cancel/manage meeting
 * list) and Meeting Schedule/Meeting Cancellations/Assignment
 * Rotations sat as their own top-level Administration tiles -- this
 * folded them together as one group. Speaker & Prayer History joined
 * the same group right after, per the user's immediate follow-up --
 * same reasoning, another meeting-planning-adjacent admin tool that
 * doesn't need its own top-level landing-page slot. Recognitions &
 * Advancements Planning and Meeting Reminder Email joined later the
 * same way.
 *
 * **"Meeting Agendas" removed entirely, 2026-11-29** -- the user's own
 * audit, same day as the sacrament_viewing/_template findings above:
 * "Those who access meetings to plan them can access the meeting
 * direction from the listed meeting in 'My Meetings'... This 'meeting
 * planning' tile is a circuitous route to get to the same place with
 * several extra clicks." Confirmed: that subtile (and the
 * `/meeting-agendas` hub behind it, 2026-09-09, now deleted outright)
 * only ever linked to `/dashboard?type=<slug>` -- the exact same
 * destination "My meetings" already links to directly, one hop
 * shorter, for every account that could ever see either (both were
 * gated on the same `<type>_planning` features). The user's own
 * follow-up on the OTHER six tiles here ("not for general consumption,
 * but for admins only. This can stay in my tools") confirmed those
 * stay exactly as they are -- only "Meeting Agendas" itself was
 * redundant.
 *
 * Gained an explicit "&larr; Home" back link (2026-09-09) per the
 * user's own request -- the AppHeader wordmark already links home, but
 * evidently wasn't read as a "back" affordance on its own.
 */
export default async function MeetingPlanningPage() {
  const { user, profile } = await getSessionUser();
  if (!user) redirect("/login");

  // Gated on "has at least one of this hub's own tiles' features"
  // rather than a single blanket flag (2026-10-04, granular-features
  // pass) -- each tile below is then shown or hidden on its own feature.
  const canMeetingSchedule = hasFeature(profile, "meeting_schedule");
  const canMeetingCancellations = hasFeature(profile, "meeting_cancellations");
  const canRotations = hasFeature(profile, "rotations");
  const canSpeakerPrayerHistory = hasFeature(profile, "speaker_prayer_history");
  const canRabnmPlanning = hasFeature(profile, "sacrament_rabnm");
  const canReminderEmail = hasFeature(profile, "meeting_reminder_email");

  if (
    !canMeetingSchedule &&
    !canMeetingCancellations &&
    !canRotations &&
    !canSpeakerPrayerHistory &&
    !canRabnmPlanning &&
    !canReminderEmail
  ) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl flex-col px-6 py-12 sm:px-8">
        <AppHeader tag="Meeting Planning" />
        <p className="mt-10 text-ink-muted">Your account doesn&rsquo;t have access to meeting planning.</p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col px-6 py-12 sm:px-8">
      <AppHeader tag="Meeting Planning" />

      <Link href="/" className="mt-6 text-xs text-ink-muted hover:text-ink">
        &larr; Home
      </Link>

      <h1 className="rise-in mt-2 font-display text-3xl leading-tight sm:text-4xl">Meeting Planning</h1>

      <div className="mt-6">
        <TileGrid>
          {canMeetingSchedule && (
            <Tile
              title="Meeting Schedule"
              href="/meeting-schedule"
            />
          )}
          {canMeetingCancellations && (
            <Tile
              title="Meeting Cancellations"
              href="/meeting-cancellations"
            />
          )}
          {canRotations && (
            <Tile
              title="Assignment Rotations"
              href="/rotations"
            />
          )}
          {canSpeakerPrayerHistory && (
            <Tile
              title="Speaker & Prayer History"
              href="/speaker-prayer-history"
            />
          )}
          {canRabnmPlanning && (
            <Tile
              title="Recognitions & Advancements Planning"
              href="/rabnm-planning"
            />
          )}
          {canReminderEmail && (
            <Tile
              title="Meeting Reminder Email"
              href="/meeting-reminder-email"
            />
          )}
        </TileGrid>
      </div>
    </main>
  );
}
