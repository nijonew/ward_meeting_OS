import { historyQuery } from "@/src/features/speaker-prayer-history/history.queries";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { Fragment, useState } from "react";
import { assignDashboardAgenda, dashboardSearch, getMeetingDashboard, updateDashboardMeeting, type MeetingDashboardUpdate } from "@/src/features/meetings/dashboard.functions";
import { meetingDashboardKey, meetingKey } from "@/src/features/meetings/meeting.queries";
import { homePageKey, invalidateAgendaGrids, invalidateAgendaViews } from "@/src/features/meetings/meeting-cache";
import { MEETING_TYPE_LABELS } from "@/lib/types";

const dateFormatter = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const dashboardTitle = (search: ReturnType<typeof dashboardSearch>) => search.type
  ? `${MEETING_TYPE_LABELS[search.type]} Planning Dashboard`
  : "Meeting Dashboard";
const columnHeadClass = "px-2 py-2 text-left font-body text-[10px] uppercase tracking-wider text-ink-muted/70";

function dashboardQuery(search: ReturnType<typeof dashboardSearch>) {
  return queryOptions({
    queryKey: [...meetingDashboardKey, search],
    queryFn: () => getMeetingDashboard({ data: search }),
    staleTime: 0,
    refetchOnMount: false,
  });
}

export const Route = createFileRoute("/dashboard")({
  validateSearch: dashboardSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => { await context.queryClient.fetchQuery(dashboardQuery(deps)); },
  head: ({ match }) => ({ meta: [{ title: dashboardTitle(match.search) }] }),
  component: MeetingDashboard,
});

function MeetingDashboard() {
  const search = Route.useSearch();
  const href = useLocation({ select: (location) => location.href });
  const query = dashboardQuery(search);
  const { data } = useSuspenseQuery(query);
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState<{ id: string; action: "cancel" | "delete" } | null>(null);

  const update = useMutation({
    mutationFn: (input: MeetingDashboardUpdate) => updateDashboardMeeting({ data: input }),
    onMutate: async (input) => {
      if (input.action === "delete") return;
      await queryClient.cancelQueries({ queryKey: query.queryKey, exact: true });
      const previous = queryClient.getQueryData(query.queryKey);
      if (previous?.status !== "ready") return;
      const optimistic = queryClient.setQueryData(query.queryKey, {
        ...previous,
        meetings: previous.meetings.map((meeting) => meeting.id === input.id ? {
          ...meeting,
          cancelled: input.action === "cancel",
          cancellationNote: input.action === "cancel" ? input.reason.trim() || null : null,
        } : meeting),
      });
      return { previous, optimistic };
    },
    onSettled: async (result, error, { id }, snapshot) => {
      if ((error || result?.error) && snapshot && queryClient.getQueryData(query.queryKey) === snapshot.optimistic) {
        queryClient.setQueryData(query.queryKey, snapshot.previous);
      }
      if (result?.success) setConfirm(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: meetingDashboardKey }),
        queryClient.invalidateQueries({ queryKey: ["calendar"] }),
        queryClient.invalidateQueries({ queryKey: meetingKey(id) }),
        queryClient.invalidateQueries({ queryKey: homePageKey }),
        queryClient.invalidateQueries(historyQuery),
      ]);
    },
  });

  const assign = useMutation({
    mutationFn: (input: { itemId: string; meetingId: string }) => assignDashboardAgenda({ data: input }),
    onSettled: async (_result, _error, { meetingId }) => {
      await Promise.all([
        invalidateAgendaViews(queryClient, [meetingId]),
        invalidateAgendaGrids(queryClient),
      ]);
    },
  });
  const destinations = data.status === "ready"
    ? data.meetings.filter((meeting) => meeting.canManage && meeting.meetingType !== "sacrament-meeting" && meeting.stage !== "archived")
    : [];
  const showType = !search.type;
  const columnCount = showType ? 4 : 3;

  return (
    <section className="grid gap-4">
      <h1 className="font-display text-display-l">{dashboardTitle(search)}</h1>
      {data.status === "signed-out" ? (
        <Link to="/login" search={{ next: href }} className="w-fit underline">Sign in to see meetings</Link>
      ) : (
        <>
          {data.unassigned.length > 0 && destinations.length > 0 && (
            <section className="grid gap-2 rounded border border-rule bg-surface p-4">
              <h2 className="font-display text-display-m">Unassigned agenda items</h2>
              <p className="text-caption text-ink-muted">
                Submitted through the public form without a specific meeting. Assign each one to a
                meeting to bring it into that meeting&rsquo;s Agenda Items for review.
              </p>
              <ul className="grid gap-2">
                {data.unassigned.map((item) => (
                  <li key={item.id} className="rounded border border-rule/60 p-3 text-body">
                    <h3 className="font-display text-display-s">{item.title}</h3>
                    {item.body && item.body !== item.title && <p>{item.body}</p>}
                    {item.submitted_by_name && <p className="text-body text-ink-muted">Submitted by {item.submitted_by_name}</p>}
                    <form className="mt-2 flex flex-wrap items-end gap-3" onSubmit={(event) => {
                      event.preventDefault();
                      const meetingId = new FormData(event.currentTarget).get("meeting_id");
                      if (typeof meetingId === "string") assign.mutate({ itemId: item.id, meetingId });
                    }}>
                      <label className="grid gap-1">Meeting
                        <select name="meeting_id" required defaultValue="" disabled={assign.isPending}
                          className="rounded border border-rule bg-paper px-2 py-1">
                          <option value="">Choose a meeting</option>
                          {destinations.map((meeting) => (
                            <option key={meeting.id} value={meeting.id}>
                              {meeting.title} · {dateFormatter.format(new Date(`${meeting.date}T00:00:00Z`))}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button className="rounded bg-accent px-3 py-1.5 text-caption font-medium text-paper hover:bg-accent-deep" disabled={assign.isPending}>Assign</button>
                    </form>
                    {assign.variables?.itemId === item.id && (assign.isError || assign.data?.error) &&
                      <p role="alert">{assign.data?.error ?? "Could not assign the agenda item."}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex items-center justify-between">
            <p className="font-body text-caption uppercase tracking-wider text-ink-muted">
              {search.type ? (
                <Link to="/dashboard" search={{ ...search, type: undefined }} className="normal-case tracking-normal text-ink-muted/70 hover:text-ink">
                  Show all types
                </Link>
              ) : "Meetings"}
              <Link to="/dashboard" search={{ ...search, past: search.past ? undefined : 1 }} className="ml-3 normal-case tracking-normal text-ink-muted/70 hover:text-ink">
                {search.past ? "Hide past meetings" : "Show past meetings"}
              </Link>
            </p>
            {data.canCreate && (
              <span className="flex items-center gap-3">
                <Link to="/meeting-schedule" className="text-caption text-ink-muted hover:text-ink">Meeting Schedule</Link>
                <Link to="/meetings/new" className="rounded bg-accent px-3 py-1.5 text-caption font-medium text-paper transition-colors hover:bg-accent-deep">
                  + New Meeting
                </Link>
              </span>
            )}
          </div>

          {data.canCreate && data.meetings.length > 0 && (
            <p className="-mt-2 text-caption text-ink-muted">
              Cancel marks a meeting as not happening -- it stays visible, with a reason, so anyone
              checking normal meeting times sees it&rsquo;s superseded. Delete removes a meeting
              record outright, for a genuine mistake like an accidental duplicate -- it only ever
              affects that one meeting&rsquo;s own data, never another meeting on the same date.
            </p>
          )}

          {data.meetings.length === 0 ? <p className="text-ink-muted">No meetings scheduled yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-body">
                <thead>
                  <tr>
                    <th className={columnHeadClass}>Date</th>
                    {showType && <th className={columnHeadClass}>Type</th>}
                    <th className={columnHeadClass}>Stage</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {data.meetings.map((meeting) => {
                    const nonAdminHref = meeting.meetingType === "sacrament-meeting" ? "/meetings/$id/public" : "/meetings/$id/archived";
                    const isConfirming = confirm?.id === meeting.id;
                    return (
                      <Fragment key={meeting.id}>
                        <tr className={[
                          "border-t border-rule-strong/40 hover:bg-accent/15",
                          meeting.cancelled ? "bg-danger/5" : "even:bg-accent-soft",
                        ].join(" ")}>
                          <td className="px-2 py-2 align-top">
                            <Link
                              preload={false}
                              className="inline-flex items-center whitespace-nowrap rounded bg-accent px-4 py-2 text-body font-medium text-paper transition-colors hover:bg-accent-deep"
                              to={meeting.canManage ? "/meetings/$id/planning" : nonAdminHref}
                              params={{ id: meeting.id }}
                            >
                              {dateFormatter.format(new Date(`${meeting.date}T00:00:00Z`))}
                            </Link>
                          </td>
                          {showType && <td className="px-2 py-2 align-top text-body text-ink-muted">{meeting.title}</td>}
                          <td className="px-2 py-2 align-top">
                            <div className="flex flex-wrap items-center gap-2">
                              {meeting.cancelled && (
                                <span className="whitespace-nowrap font-body text-[10px] uppercase tracking-wider text-danger">
                                  Cancelled{meeting.cancellationNote ? ` for ${meeting.cancellationNote}` : ""}
                                </span>
                              )}
                              {meeting.noActivity && !meeting.cancelled && (
                                <span className="whitespace-nowrap font-body text-[10px] uppercase tracking-wider text-ink-muted/50">
                                  No Activity
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-2 align-top">
                            {meeting.canManage && (
                              <div className="flex flex-wrap items-center gap-2">
                                {meeting.stage !== "archived" && (
                                  isConfirming && confirm.action === "cancel" ? null : meeting.cancelled
                                    ? <button className="underline" disabled={update.isPending} onClick={() => update.mutate({ id: meeting.id, action: "restore" })}>Restore</button>
                                    : <button className="underline" disabled={update.isPending} onClick={() => { update.reset(); setConfirm({ id: meeting.id, action: "cancel" }); }}>Cancel</button>
                                )}
                                {!(isConfirming && confirm.action === "delete") && (
                                  <button className="text-danger underline" disabled={update.isPending}
                                    onClick={() => { update.reset(); setConfirm({ id: meeting.id, action: "delete" }); }}>Delete</button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                        {isConfirming && (
                          <tr className="border-t border-rule-strong/40 bg-surface">
                            <td colSpan={columnCount} className="px-2 py-2">
                              <form className="flex flex-wrap items-center gap-3" onSubmit={(event) => {
                                event.preventDefault();
                                const reason = String(new FormData(event.currentTarget).get("reason") ?? "");
                                update.mutate(confirm.action === "cancel"
                                  ? { id: meeting.id, action: "cancel", reason }
                                  : { id: meeting.id, action: "delete" });
                              }}>
                                {confirm.action === "cancel" ? (
                                  <label className="grid gap-1 text-body">Reason
                                    <input name="reason" className="rounded border border-rule bg-paper px-2 py-1" />
                                  </label>
                                ) : <p className="text-body">Delete this meeting and all its agenda, assignments, and notes?</p>}
                                <button className="rounded bg-danger px-3 py-1.5 text-caption font-medium text-paper hover:opacity-90" disabled={update.isPending}>
                                  {confirm.action === "cancel" ? "Confirm cancellation" : "Permanently delete"}
                                </button>
                                <button className="text-caption underline" type="button" disabled={update.isPending} onClick={() => setConfirm(null)}>Go back</button>
                              </form>
                              {update.variables?.id === meeting.id && (update.isError || update.data?.error) &&
                                <p role="alert" className="mt-1 text-body text-danger">{update.data?.error ?? "Could not update the meeting."}</p>}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
