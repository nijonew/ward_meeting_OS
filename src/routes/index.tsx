import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { sessionQuery } from "../features/auth/session.queries";
import { homeProgramQuery } from "../features/meetings/meeting.queries";

import { getHomeNavigation } from "../features/meetings/home-navigation.functions";

const homeNavigationQuery = queryOptions({
  queryKey: ["home", "navigation"],
  queryFn: () => getHomeNavigation(),
});

const tileClass = "rounded border border-rule bg-surface p-4 font-display font-semibold";

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.fetchQuery(homeProgramQuery),
      context.queryClient.fetchQuery(homeNavigationQuery),
    ]);
  },
  component: Home,
});

function Home() {
  const { data: programId } = useSuspenseQuery(homeProgramQuery);
  const { data: { signedIn } } = useSuspenseQuery(sessionQuery);
  const { data: navigation } = useSuspenseQuery(homeNavigationQuery);
  return (
    <>
      {signedIn && (
        <Link to="/dashboard" search={{ type: undefined, readonly: undefined, past: undefined }}
          className={tileClass}>My meetings</Link>
      )}
      {signedIn && <Link to="/reminders" className={tileClass}>My reminders</Link>}
      {programId ? (
        <Link to="/meetings/$id/public" params={{ id: programId }} className={tileClass}>
          Sacrament Meeting Program
        </Link>
      ) : (
        <div className="rounded border border-rule bg-surface p-4">
          <p className="font-display font-semibold">Sacrament Meeting Program</p>
          <p className="text-sm text-ink-muted">Available on the day of the meeting.</p>
        </div>
      )}
      <Link to="/announcements/public" className={tileClass}>
        Announcements
      </Link>
      <Link to="/calendar" search={{ y: undefined, m: undefined }} className={tileClass}>
        Calendar
      </Link>
      {navigation.verified && (
        <>
          <Link to="/youth-activities" search={{ readonly: 1 }} className={tileClass}>Youth activities</Link>
          <Link to="/ym-yw-lessons" search={{ class: undefined, through: undefined }} className={tileClass}>YM/YW lessons</Link>
          <Link to="/adult-teaching-lessons" search={{ class: undefined, through: undefined }} className={tileClass}>
            Elders Quorum and Relief Society lessons
          </Link>
        </>
      )}
      {navigation.meetingPlanning && <Link to="/meeting-planning" className={tileClass}>Meeting planning</Link>}
      {navigation.callingPlanning && <Link to="/calling-planning" search={{ calling: undefined }} className={tileClass}>Calling planning</Link>}
      {navigation.musicPlanning && <Link to="/music" className={tileClass}>Sacrament music planning</Link>}
      {navigation.youthPlanning && <Link to="/youth-activity-planning" className={tileClass}>Youth activity planning</Link>}
      {navigation.submitAnnouncement && <Link to="/submit/announcement" className={tileClass}>Submit an announcement</Link>}
      {navigation.manageAnnouncements && <Link to="/announcements" className={tileClass}>Manage announcements</Link>}
    </>
  );
}
