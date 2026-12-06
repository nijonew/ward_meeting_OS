import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Calendar } from "@/components/calendar/Calendar";
import { calendarSearch, getCalendar } from "../features/calendar/calendar.functions";

function calendarQuery(search: ReturnType<typeof calendarSearch>) {
  return queryOptions({
    queryKey: ["calendar", search.y ?? null, search.m ?? null],
    queryFn: () => getCalendar({ data: search }),
    staleTime: 0,
    refetchOnMount: false,
  });
}

export const Route = createFileRoute("/calendar")({
  validateSearch: calendarSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => { await context.queryClient.fetchQuery(calendarQuery(deps)); },
  head: () => ({ meta: [{ title: "Calendar" }] }),
  component: CalendarPage,
});

function CalendarPage() {
  const { data } = useSuspenseQuery(calendarQuery(Route.useSearch()));
  return (
    <>
      <Link to="/events" search={{ view: data.isVerified ? "both" : "ward" }} className="w-fit underline">Scheduled events</Link>
      <Calendar {...data}
        monthLink={(search, label, className) => <Link to="/calendar" search={{ y: search.y, m: search.m }} className={className}>{label}</Link>}
        itemLink={({ id, view }, label) => view === "public"
          ? <Link to="/meetings/$id/public" params={{ id }} preload={false} className="hover:underline">{label}</Link>
          : <Link to="/meetings/$id" params={{ id }} preload={false} className="hover:underline">{label}</Link>}
      />
    </>
  );
}
