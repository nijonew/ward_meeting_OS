import { Link, createFileRoute } from "@tanstack/react-router";
import { Calendar } from "@/components/calendar/Calendar";
import { calendarSearch, getCalendar } from "../features/calendar/calendar.functions";

export const Route = createFileRoute("/calendar")({
  validateSearch: calendarSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getCalendar({ data: deps }),
  head: () => ({ meta: [{ title: "Calendar" }] }),
  component: CalendarPage,
});

function CalendarPage() {
  const data = Route.useLoaderData();
  return (
    <Calendar {...data}
      monthLink={(search, label, className) => <Link to="/calendar" search={{ y: search.y, m: search.m }} className={className}>{label}</Link>}
      itemLink={(href, label) => <a href={href} className="hover:underline">{label}</a>}
    />
  );
}
