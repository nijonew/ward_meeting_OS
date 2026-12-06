import { historyQuery } from "@/src/features/speaker-prayer-history/history.queries";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { assignDashboardAgenda, dashboardSearch, getMeetingDashboard, updateDashboardMeeting, type MeetingDashboardUpdate } from "@/src/features/meetings/dashboard.functions";
import { meetingDashboardKey, meetingKey } from "@/src/features/meetings/meeting.queries";
import { MEETING_TYPE_LABELS } from "@/lib/types";

const dateFormatter = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const dashboardTitle = (search: ReturnType<typeof dashboardSearch>) => search.type
  ? `${MEETING_TYPE_LABELS[search.type]} Planning Dashboard`
  : "Meeting Dashboard";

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
        queryClient.invalidateQueries({ queryKey: ["home", "public-program"] }),
        queryClient.invalidateQueries(historyQuery),
      ]);
    },
  });

  const assign = useMutation({
    mutationFn: (input: { itemId: string; meetingId: string }) => assignDashboardAgenda({ data: input }),
    onSettled: async (_result, _error, { meetingId }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: meetingDashboardKey }),
        queryClient.invalidateQueries({ queryKey: meetingKey(meetingId) }),
      ]);
    },
  });
  const destinations = data.status === "ready"
    ? data.meetings.filter((meeting) => meeting.canManage && meeting.meetingType !== "sacrament-meeting" && meeting.stage !== "archived")
    : [];

  return (
    <section className="grid gap-4">
      <h1 className="font-display text-3xl">{dashboardTitle(search)}</h1>
      {data.status === "signed-out" ? (
        <Link to="/login" search={{ error: undefined }} className="w-fit underline">Sign in to see meetings</Link>
      ) : (
        <>
          <div className="flex flex-wrap gap-4">
            <Link to="/ym-yw-lessons" search={{ through: undefined, class: undefined }} className="underline">YM/YW lessons</Link>
            <Link to="/adult-teaching-lessons" search={{ through: undefined, class: undefined }} className="underline">Adult lessons</Link>
            <Link to="/youth-activities" search={{ readonly: undefined }} className="underline">Youth activities</Link>
            {data.canManageRabnm && <Link to="/rabnm-planning" className="underline">Recognitions and advancements</Link>}
            {data.canPlanCallings && <Link to="/calling-planning" search={{ calling: undefined }} className="underline">Calling planning</Link>}
            {data.canManageCallings && <Link to="/callings" className="underline">Callings</Link>}
            {data.canViewAssignmentHistory && <Link to="/speaker-prayer-history" className="underline">Speaker and prayer history</Link>}
            {data.canPlanMusic && <Link to="/music" className="underline">Music planning</Link>}
            {data.canAccessAdminTables && <Link to="/admin" className="underline">Table admin</Link>}
            {data.canAddAnnouncement && <Link to="/submit/announcement" className="underline">Submit announcement</Link>}
            {data.canManageAnnouncements && <Link to="/announcements" className="underline">Manage announcements</Link>}
            {data.canManageSchedule && <Link to="/meeting-schedule" className="underline">Meeting schedule</Link>}
            {data.canManageCancellations && <Link to="/meeting-cancellations" className="underline">Meeting cancellations</Link>}
            {data.canCreate && <Link to="/meetings/new" className="underline">New meeting</Link>}
            {search.type && <Link to="/dashboard" search={{ ...search, type: undefined }} className="underline">Show all types</Link>}
            <Link to="/dashboard" search={{ ...search, past: search.past ? undefined : 1 }} className="underline">
              {search.past ? "Hide past meetings" : "Show past meetings"}
            </Link>
          </div>
          {data.unassigned.length > 0 && destinations.length > 0 && (
            <section className="grid gap-2">
              <h2 className="font-display text-xl">Unassigned agenda items</h2>
              <ul className="grid gap-2">
                {data.unassigned.map((item) => (
                  <li key={item.id} className="grid gap-2 rounded border border-rule bg-surface p-3">
                    <h3 className="font-semibold">{item.title}</h3>
                    {item.body && item.body !== item.title && <p>{item.body}</p>}
                    {item.submitted_by_name && <p className="text-sm text-ink-muted">Submitted by {item.submitted_by_name}</p>}
                    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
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
                      <button className="underline" disabled={assign.isPending}>Assign agenda item</button>
                    </form>
                    {assign.variables?.itemId === item.id && (assign.isError || assign.data?.error) &&
                      <p role="alert">{assign.data?.error ?? "Could not assign the agenda item."}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {data.meetings.length === 0 ? <p>No meetings to show.</p> : (
            <ul className="divide-y divide-rule rounded border border-rule">
              {data.meetings.map((meeting) => (
                <li key={meeting.id} className="grid gap-2 bg-surface p-3 even:bg-accent-soft">
                  <div className="flex flex-wrap items-center gap-3">
                    <Link preload={false} className="rounded bg-accent px-3 py-2 text-paper"
                      to={meeting.canManage ? "/meetings/$id/planning" : meeting.meetingType === "sacrament-meeting"
                        ? "/meetings/$id/public" : "/meetings/$id/archived"} params={{ id: meeting.id }}>
                      {dateFormatter.format(new Date(`${meeting.date}T00:00:00Z`))}
                    </Link>
                    {!search.type && <span>{meeting.title}</span>}
                    {meeting.cancelled && <span>Cancelled{meeting.cancellationNote ? ` for ${meeting.cancellationNote}` : ""}</span>}
                    {meeting.noActivity && !meeting.cancelled && <span>No activity</span>}
                    {meeting.canManage && (
                      <div className="flex gap-3">
                        {meeting.stage !== "archived" && (
                          confirm?.id === meeting.id && confirm.action === "cancel" ? null : meeting.cancelled
                            ? <button className="underline" disabled={update.isPending} onClick={() => update.mutate({ id: meeting.id, action: "restore" })}>Restore meeting</button>
                            : <button className="underline" disabled={update.isPending} onClick={() => { update.reset(); setConfirm({ id: meeting.id, action: "cancel" }); }}>Cancel meeting</button>
                        )}
                        <button className="text-danger underline" disabled={update.isPending}
                          onClick={() => { update.reset(); setConfirm({ id: meeting.id, action: "delete" }); }}>Delete meeting</button>
                      </div>
                    )}
                  </div>
                  {confirm?.id === meeting.id && (
                    <form className="flex flex-wrap items-center gap-3" onSubmit={(event) => {
                      event.preventDefault();
                      const reason = String(new FormData(event.currentTarget).get("reason") ?? "");
                      update.mutate(confirm.action === "cancel"
                        ? { id: meeting.id, action: "cancel", reason }
                        : { id: meeting.id, action: "delete" });
                    }}>
                      {confirm.action === "cancel" ? (
                        <label className="grid gap-1">Reason <input name="reason" className="rounded border border-rule bg-paper px-2 py-1" /></label>
                      ) : <p>Delete this meeting and all its agenda, assignments, and notes?</p>}
                      <button className="text-danger underline" disabled={update.isPending}>
                        {confirm.action === "cancel" ? "Confirm cancellation" : "Permanently delete"}
                      </button>
                      <button className="underline" type="button" disabled={update.isPending} onClick={() => setConfirm(null)}>Go back</button>
                    </form>
                  )}
                  {update.variables?.id === meeting.id && (update.isError || update.data?.error) &&
                    <p role="alert">{update.data?.error ?? "Could not update the meeting."}</p>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
