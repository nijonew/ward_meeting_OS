import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { eventSearch, getScheduledEvents } from "@/src/features/events/events.functions";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";

import { scheduledEventsKey } from "@/src/features/events/event-cache";

function eventsQuery(search: ReturnType<typeof eventSearch>) {
  return queryOptions({ queryKey: [...scheduledEventsKey, search.view], queryFn: () => getScheduledEvents({ data: search }) });
}

export const Route = createFileRoute("/events")({
  validateSearch: eventSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => { await context.queryClient.fetchQuery(eventsQuery(deps)); },
  component: ScheduledEvents,
});

function ScheduledEvents() {
  const search = Route.useSearch();
  const { data } = useSuspenseQuery(eventsQuery(search));
  const filters = data.verified ? ["both", "youth", "ward"] as const : ["ward"] as const;
  return (
    <section className="grid gap-4">
      <h1 className="font-display text-display-l">Scheduled events</h1>
      {filters.length > 1 && (
        <nav aria-label="Event type" className="flex gap-4">
          {filters.map((view) => <Link key={view} to="/events" search={{ view }}
            aria-current={view === search.view ? "page" : undefined} className={view === search.view ? "font-semibold" : "underline"}>
            {{ both: "All", youth: "Youth", ward: "Ward" }[view]}
          </Link>)}
        </nav>
      )}
      {data.verified && <Link to="/youth-activities" search={{ readonly: 1 }} className="w-fit underline">Youth activities</Link>}
      {data.canManage && <Link to="/ward-events" className="w-fit underline">Manage ward events</Link>}
      {!data.verified && search.view === "youth" ? <p>A verified account is required to view youth events.</p>
        : !data.events.length ? <p>Nothing scheduled yet.</p> : (
          <ul className="grid gap-2">
            {data.events.map((event) => (
              <li key={event.key} className="grid gap-1 rounded border border-rule bg-surface p-3">
                <h2 className="font-display text-display-s">{event.title}</h2>
                <p>{formatAnnouncementDate(event.date)}{event.time ? ` · ${event.time.slice(0, 5)}` : ""}{search.view === "both" && ` · ${event.kind}`}</p>
                {event.cancelled ? <p className="text-danger">Cancelled{event.reason ? ` for ${event.reason}` : ""}</p> : event.detail && <p>{event.detail}</p>}
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
