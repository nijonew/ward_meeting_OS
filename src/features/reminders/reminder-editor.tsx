import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ReminderForm } from "@/components/reminders/ReminderForm";
import { saveReminder } from "./reminders.functions";
import { reminderFormQuery } from "./reminders.queries";
import { invalidateReminderViews } from "./reminder-cache";

export function ReminderEditor({ id }: { id?: string }) {
  return <ReminderEditorScreen key={id ?? "new"} id={id} />;
}

function ReminderEditorScreen({ id }: { id?: string }) {
  const { data } = useSuspenseQuery(reminderFormQuery(id));
  const [initial] = useState(() => data.status === "ready" ? data.reminder : null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const save = useMutation({
    mutationFn: (form: FormData) => saveReminder({ data: form }),
    onSuccess: async (result) => {
      if (!result.success) return;
      await invalidateReminderViews(queryClient);
      await navigate({ to: "/reminders" });
    },
  });

  return (
    <section className="grid gap-3">
      <Link to="/reminders" className="w-fit underline">My reminders</Link>
      <h1 className="font-display text-3xl">{id ? "Edit reminder" : "Add reminder"}</h1>
      {data.status === "ready" ? (
        <ReminderForm mode={id ? "edit" : "create"} callings={data.callings} initial={initial ?? undefined}
          pending={save.isPending} onSubmit={async (form) => {
            if (id) form.set("reminder_id", id);
            if (initial) form.set("reminder_revision", initial.revision);
            save.mutate(form);
          }} />
      ) : (
        <p>{data.status === "unavailable" ? "This reminder isn’t available to edit." : "An admin needs to verify your account before you can use reminders."}</p>
      )}
      {(save.isError || save.data?.error) && <p role="alert">{save.data?.error ?? "Could not save your reminder."}</p>}
    </section>
  );
}
