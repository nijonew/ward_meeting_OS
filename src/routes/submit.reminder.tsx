import { createFileRoute, redirect } from "@tanstack/react-router";
import { ReminderEditor } from "@/src/features/reminders/reminder-editor";
import { reminderFormQuery } from "@/src/features/reminders/reminders.queries";

export const Route = createFileRoute("/submit/reminder")({
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(reminderFormQuery());
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: () => <ReminderEditor />,
});
