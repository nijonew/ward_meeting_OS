import { Link, createFileRoute } from "@tanstack/react-router";
import { getHomePublicProgram } from "../features/meetings/public-program.functions";

export const Route = createFileRoute("/")({
  loader: () => getHomePublicProgram(),
  component: Home,
});

function Home() {
  const programId = Route.useLoaderData();
  return (
    <>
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
