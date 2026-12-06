import { createFileRoute, redirect } from "@tanstack/react-router";
import { ReminderEditor } from "@/src/features/reminders/reminder-editor";
import { reminderFormQuery } from "@/src/features/reminders/reminders.queries";

export const Route = createFileRoute("/reminders_/$id/edit")({
  loader: async ({ location, context, params }) => {
    const data = await context.queryClient.fetchQuery(reminderFormQuery(params.id));
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: EditReminder,
});

function EditReminder() {
  const { id } = Route.useParams();
  return <ReminderEditor key={id} id={id} />;
}
