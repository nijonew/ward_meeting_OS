import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { sessionQuery } from "../features/auth/session.queries";
import { homeProgramQuery } from "../features/meetings/meeting.queries";

export const Route = createFileRoute("/")({
  loader: async ({ context }) => { await context.queryClient.fetchQuery(homeProgramQuery); },
  component: Home,
});

function Home() {
  const { data: programId } = useSuspenseQuery(homeProgramQuery);
  const { data: { signedIn } } = useSuspenseQuery(sessionQuery);
  return (
    <>
      {signedIn && (
        <Link to="/dashboard" search={{ type: undefined, readonly: undefined, past: undefined }}
          className="rounded border border-rule bg-surface p-4 font-display font-semibold">My meetings</Link>
      )}
      {signedIn && <Link to="/reminders" className="rounded border border-rule bg-surface p-4 font-display font-semibold">My reminders</Link>}
      {programId ? (
        <Link to="/meetings/$id/public" params={{ id: programId }} className="rounded border border-rule bg-surface p-4 font-display font-semibold">
          Sacrament Meeting Program
        </Link>
      ) : (
        <div className="rounded border border-rule bg-surface p-4">
          <p className="font-display font-semibold">Sacrament Meeting Program</p>
          <p className="text-sm text-ink-muted">Available on the day of the meeting.</p>
        </div>
      )}
      <Link to="/announcements/public" className="rounded border border-rule bg-surface p-4 font-display font-semibold">
        Announcements
      </Link>
      <Link to="/calendar" search={{ y: undefined, m: undefined }} className="rounded border border-rule bg-surface p-4 font-display font-semibold">
        Calendar
      </Link>
    </>
  );
}
