import { Link, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  return (
    <>
      <Link to="/announcements/public" className="rounded border border-rule bg-surface p-4 font-display font-semibold">
        Announcements
      </Link>
      <Link to="/calendar" search={{ y: undefined, m: undefined }} className="rounded border border-rule bg-surface p-4 font-display font-semibold">
        Calendar
      </Link>
    </>
  );
}
