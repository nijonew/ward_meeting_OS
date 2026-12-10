import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import { formatReminderRecurrencePhrase, reminderDisplayStatus, type ReminderDisplayStatus, type ReminderStatus } from "@/lib/data/reminder-rules";
import { setReminderStatus } from "@/src/features/reminders/reminders.functions";
import { reminderKey, remindersQuery } from "@/src/features/reminders/reminders.queries";

import { invalidateReminderViews } from "@/src/features/reminders/reminder-cache";

const labels: Record<ReminderDisplayStatus, string> = {
  overdue: "Overdue", due_soon: "Due soon", upcoming: "Upcoming", expired: "Expired", archived: "Archived",
};
const order = Object.keys(labels);

export const Route = createFileRoute("/reminders")({
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(remindersQuery);
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: Reminders,
});

function Reminders() {
  const { data } = useSuspenseQuery(remindersQuery);
  const client = useQueryClient();
  const update = useMutation({
    mutationFn: (input: { id: string; status: ReminderStatus }) => setReminderStatus({ data: input }),
    onMutate: async ({ id, status }) => {
      await client.cancelQueries({ queryKey: reminderKey, exact: true });
      const previous = client.getQueryData(remindersQuery.queryKey);
      if (previous?.status !== "ready") return;
      const replace = (rows: typeof previous.personal) => rows.map((row) => row.id === id ? { ...row, status } : row);
      const optimistic = client.setQueryData<typeof previous>(remindersQuery.queryKey, {
        ...previous, personal: replace(previous.personal), byCalling: replace(previous.byCalling),
      });
      return { previous, optimistic };
    },
    onSettled: async (result, error, _input, snapshot) => {
      if ((error || result?.error) && snapshot && client.getQueryData(remindersQuery.queryKey) === snapshot.optimistic) {
        client.setQueryData(remindersQuery.queryKey, snapshot.previous);
      }
      await invalidateReminderViews(client);
    },
  });

  return (
    <section className="grid gap-4">
      <h1 className="font-display text-display-l">My reminders</h1>
      {data.status !== "ready" ? <p>An admin needs to verify your account before you can use reminders.</p> : (
        <>
          <Link to="/submit/reminder" className="w-fit underline">Add reminder</Link>
          {([["Personal", data.personal], ["By calling", data.byCalling]] as const).map(([title, reminders]) => {
            const rows = reminders.map((reminder) => ({ reminder, ...reminderDisplayStatus(reminder, data.today) }))
              .sort((a, b) => order.indexOf(a.displayStatus) - order.indexOf(b.displayStatus)
                || (a.nextOccurrence ?? "").localeCompare(b.nextOccurrence ?? ""));
            return (
              <section key={title} className="grid gap-2">
                <h2 className="font-display text-display-m">{title}</h2>
                {!rows.length ? <p>No reminders yet.</p> : (
                  <ul className="grid gap-2">
                    {rows.map(({ reminder, nextOccurrence, displayStatus }) => (
                      <li key={reminder.id} className="grid gap-2 rounded border border-rule bg-surface p-3">
                        <h3 className="font-display text-display-s">{reminder.title}</h3>
                        {reminder.calling_name && <p>{reminder.calling_name}</p>}
                        {reminder.body && <p className="whitespace-pre-wrap">{reminder.body}</p>}
                        {reminder.is_recurring && <p>{formatReminderRecurrencePhrase(reminder)}</p>}
                        {!reminder.is_recurring && reminder.due_date && <p>Due {formatAnnouncementDate(reminder.due_date)}</p>}
                        {reminder.is_recurring && nextOccurrence && <p>Next {formatAnnouncementDate(nextOccurrence)}</p>}
                        <div className="flex gap-3">
                          <span>{labels[displayStatus]}</span>
                          <Link to="/reminders/$id/edit" params={{ id: reminder.id }} className="underline">Edit</Link>
                          <button type="button" disabled={update.isPending} className="underline"
                            onClick={() => update.mutate({ id: reminder.id, status: reminder.status === "archived" ? "active" : "archived" })}>
                            {reminder.status === "archived" ? "Restore" : "Archive"}
                          </button>
                        </div>
                        {update.variables?.id === reminder.id && (update.isError || update.data?.error) &&
                          <p role="alert">{update.data?.error ?? "Could not update the reminder."}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </>
      )}
    </section>
  );
}
