import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { sendMeetingReminder } from "@/src/features/meetings/meeting-reminder.functions";
import { meetingReminderDraftQuery, reminderMeetingsQuery } from "@/src/features/meetings/meeting-tools.queries";

export const Route = createFileRoute("/meeting-reminder-email")({
  validateSearch: (search: Record<string, unknown>): { meeting?: string } => ({
    meeting: typeof search.meeting === "string" ? search.meeting : undefined,
  }),
  loaderDeps: ({ search }) => ({ meeting: search.meeting }),
  loader: async ({ location, context, deps }) => {
    const result = await context.queryClient.fetchQuery(reminderMeetingsQuery);
    if (result.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
    if (result.status !== "ready") return;
    const meeting = result.meetings.find(({ id }) => id === deps.meeting) ?? result.meetings[0];
    if (meeting) await context.queryClient.fetchQuery(meetingReminderDraftQuery(meeting.id));
  },
  component: MeetingReminderEmail,
});

function MeetingReminderEmail() {
  const { data } = useSuspenseQuery(reminderMeetingsQuery);
  const navigate = Route.useNavigate();
  const { meeting } = Route.useSearch();
  const selected = data.status === "ready" ? data.meetings.find(({ id }) => id === meeting) ?? data.meetings[0] : null;
  return (
    <section className="grid gap-4">
      <Link to="/meeting-planning" className="underline">Meeting planning</Link>
      <h1 className="font-display text-display-l">Meeting reminder email</h1>
      {data.status !== "ready" ? <p>Your account doesn’t have access to this tool.</p> : selected ? (
        <>
          <label className="grid gap-1">
            Meeting
            <select value={selected.id} className="rounded border border-rule p-2"
              onChange={(event) => void navigate({ search: { meeting: event.currentTarget.value } })}>
              {data.meetings.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <ReminderComposer key={selected.id} meetingId={selected.id} />
        </>
      ) : <p>No upcoming Bishopric, Ward Council, or Youth Council meetings.</p>}
    </section>
  );
}

function ReminderComposer({ meetingId }: { meetingId: string }) {
  const { data } = useSuspenseQuery(meetingReminderDraftQuery(meetingId));
  const send = useMutation({
    mutationFn: (form: FormData) => {
      form.set("meeting_id", meetingId);
      return sendMeetingReminder({ data: form });
    },
    retry: false,
  });
  if (data.status !== "ready") return <p>This meeting is no longer available for reminders.</p>;

  return (
    <form className="grid gap-4" onSubmit={(event) => {
      event.preventDefault();
      if (!send.isPending) send.mutate(new FormData(event.currentTarget));
    }}>
      <label className="grid gap-1">
        Subject
        <input name="subject" required defaultValue={data.subject} className="rounded border border-rule p-2" />
      </label>
      <label className="grid gap-1">
        Message
        <textarea name="body" rows={12} required defaultValue={data.body} className="rounded border border-rule p-2" />
      </label>
      <fieldset className="grid gap-2">
        <legend className="font-body text-mono-label uppercase text-ink-muted">Recipients</legend>
        {data.attendees.length ? data.attendees.map(({ id, name, email }) => (
          <label key={id} className="flex items-center gap-2">
            <input type="checkbox" name="recipient_id" value={id} defaultChecked={data.assignedIds.includes(id)} />
            <span>{name} <span className="text-ink-muted">({email})</span></span>
          </label>
        )) : <p>No attendees have a linked account with an email address.</p>}
      </fieldset>
      <button type="submit" disabled={send.isPending || !data.attendees.length}
        className="w-fit rounded bg-accent px-4 py-2 text-paper disabled:opacity-50">
        {send.isPending ? "Sending…" : "Send reminder"}
      </button>
      {send.data?.error && <p role="alert" className="text-danger">{send.data.error}</p>}
      {send.isError && <p role="alert" className="text-danger">Could not send the reminder.</p>}
      {Boolean(send.data?.sentCount) && send.data && <p role="status">Sent to {send.data.sentCount} {send.data.sentCount === 1 ? "recipient" : "recipients"}.</p>}
    </form>
  );
}
