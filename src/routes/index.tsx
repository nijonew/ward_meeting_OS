import type { ReactNode } from "react";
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

// Tile spec per design.md ("The Ledger"): surface background, 1px rule
// border, 4px radius, no shadow -- every ordinary nav tile shares this.
const tileClass = "block rounded border border-rule bg-surface p-4 font-display font-semibold hover:bg-ink/5";

// design.md's own anti-pattern list: "No identical card grids pretending
// every tile is equally important -- vary emphasis by what the tile
// actually is." The live Sacrament Meeting Program is the one "this is
// happening now" tile on this page, so it alone gets the accent
// treatment design.md reserves for "the single most important
// interactive thing on a screen," instead of looking identical to a
// plain nav link.
const liveTileClass = "block rounded border border-accent bg-accent-soft p-4 font-display font-semibold hover:bg-accent-soft/70";

// Sentence case, Archivo semibold, muted -- design.md: "Don't set Archivo
// in full caps beyond a two-word label -- at display weight it turns
// shouty," and section headings are secondary to the tiles themselves.
const sectionHeadingClass = "font-display text-sm font-semibold text-ink-muted";

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    await context.queryClient.fetchQuery(homePageQuery);
  },
  component: Home,
});

function Section({ title, items }: { title: string; items: ReactNode[] }) {
  if (items.length === 0) return null;
  return (
    <section className="grid gap-2">
      <h2 className={sectionHeadingClass}>{title}</h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

function Home() {
  const { data: { signedIn } } = useSuspenseQuery(sessionQuery);
  const { data: { programId, programLoadFailed, ...navigation }, refetch, isFetching } = useSuspenseQuery(homePageQuery);

  const thisWeek: ReactNode[] = [
    programId ? (
      <Link to="/meetings/$id/public" params={{ id: programId }} className={liveTileClass}>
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
    ),
    <Link to="/announcements/public" className={tileClass}>Announcements</Link>,
    <Link to="/calendar" search={{ y: undefined, m: undefined }} className={tileClass}>Calendar</Link>,
    navigation.verified && <Link to="/youth-activities" search={{ readonly: 1 }} className={tileClass}>Youth activities</Link>,
    navigation.verified && <Link to="/ym-yw-lessons" search={{ class: undefined, through: undefined }} className={tileClass}>YM/YW lessons</Link>,
    navigation.verified && (
      <Link to="/adult-teaching-lessons" search={{ class: undefined, through: undefined }} className={tileClass}>
        Elders Quorum and Relief Society lessons
      </Link>
    ),
  ].filter(Boolean) as ReactNode[];

  const myMeetings: ReactNode[] = signedIn
    ? ([
        <Link to="/dashboard" search={{ type: undefined, readonly: undefined, past: undefined }} className={tileClass}>
          My meetings
        </Link>,
        ...navigation.visibleMeetingTypes.map((type) => (
          <Link key={type} to="/dashboard" search={{ type, readonly: undefined, past: undefined }} className={tileClass}>
            {MEETING_TYPE_LABELS[type]}
          </Link>
        )),
        navigation.canPreviewProgram && (
          <Link to="/dashboard" search={{ type: "sacrament-meeting", readonly: 1, past: undefined }} className={tileClass}>
            Sacrament meeting programs
          </Link>
        ),
        navigation.submitAgenda && <Link to="/submit/agenda-item" className={tileClass}>Submit an agenda item</Link>,
      ].filter(Boolean) as ReactNode[])
    : [];

  const myReminders: ReactNode[] = signedIn
    ? [<Link to="/reminders" className={tileClass}>My reminders</Link>]
    : [];

  const announcements: ReactNode[] = [
    navigation.submitAnnouncement && <Link to="/submit/announcement" className={tileClass}>Submit an announcement</Link>,
    navigation.manageAnnouncements && <Link to="/announcements" className={tileClass}>Manage announcements</Link>,
  ].filter(Boolean) as ReactNode[];

  const meetingPlanning: ReactNode[] = [
    navigation.meetingPlanning && <Link to="/meeting-planning" className={tileClass}>Meeting planning</Link>,
    navigation.callingPlanning && <Link to="/calling-planning" search={{ calling: undefined }} className={tileClass}>Calling planning</Link>,
    navigation.musicPlanning && <Link to="/music" className={tileClass}>Sacrament music planning</Link>,
  ].filter(Boolean) as ReactNode[];

  const youthProgram: ReactNode[] = [
    navigation.youthPlanning && <Link to="/youth-activity-planning" className={tileClass}>Youth activity planning</Link>,
  ].filter(Boolean) as ReactNode[];

  return (
    <div className="grid gap-8">
      <Section title="This week" items={thisWeek} />
      <Section title="My meetings" items={myMeetings} />
      <Section title="My reminders" items={myReminders} />
      <Section title="Announcements" items={announcements} />
      <Section title="Meeting planning" items={meetingPlanning} />
      <Section title="Youth program" items={youthProgram} />
    </div>
  );
}
