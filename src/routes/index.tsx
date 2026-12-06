import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { MEETING_TYPE_LABELS } from "@/lib/types";
import { sessionQuery } from "../features/auth/session.queries";
import { getHomePage } from "../features/meetings/home-page.functions";
import { homePageKey } from "../features/meetings/meeting-cache";

const homePageQuery = queryOptions({
  queryKey: homePageKey,
  queryFn: () => getHomePage(),
});

const tileClass = "rounded border border-rule bg-surface p-4 font-display font-semibold";

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    await context.queryClient.fetchQuery(homePageQuery);
  },
  component: Home,
});

function Home() {
  const { data: { signedIn } } = useSuspenseQuery(sessionQuery);
  const { data: { programId, programLoadFailed, ...navigation }, refetch, isFetching } = useSuspenseQuery(homePageQuery);
  return (
    <>
      {signedIn && (
        <Link to="/dashboard" search={{ type: undefined, readonly: undefined, past: undefined }}
          className={tileClass}>My meetings</Link>
      )}
      {navigation.visibleMeetingTypes.map((type) => (
        <Link key={type} to="/dashboard" search={{ type, readonly: undefined, past: undefined }} className={tileClass}>
          {MEETING_TYPE_LABELS[type]}
        </Link>
      ))}
      {navigation.canPreviewProgram && (
        <Link to="/dashboard" search={{ type: "sacrament-meeting", readonly: 1, past: undefined }} className={tileClass}>
          Sacrament meeting programs
        </Link>
      )}
      {navigation.submitAgenda && <Link to="/submit/agenda-item" className={tileClass}>Submit an agenda item</Link>}
      {signedIn && <Link to="/reminders" className={tileClass}>My reminders</Link>}
      {programId ? (
        <Link to="/meetings/$id/public" params={{ id: programId }} className={tileClass}>
          Sacrament Meeting Program
        </Link>
      ) : (
        <div className="rounded border border-rule bg-surface p-4">
          <p className="font-display font-semibold">Sacrament Meeting Program</p>
          {programLoadFailed ? (
            <div role="alert" className="text-sm text-ink-muted">
              <p>Could not check whether the program is available.</p>
              <button type="button" className="underline" disabled={isFetching} onClick={() => void refetch()}>Try again</button>
            </div>
          ) : <p className="text-sm text-ink-muted">Available on the day of the meeting.</p>}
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
