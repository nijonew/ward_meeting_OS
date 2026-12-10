import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { invalidateYouthActivitySchedule } from "@/src/features/youth-activities/youth-activity-cache";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import { ACTIVITY_CLASSES } from "@/lib/data/class-activities-shared";
import { changeYouthCancellationWindow, getYouthCancellationWindows } from "@/src/features/youth-activities/youth-activities.functions";

const windowsQuery = queryOptions({ queryKey: ["youth-cancellation-windows"], queryFn: () => getYouthCancellationWindows() });
const fieldClass = "rounded border border-rule bg-paper px-2 py-2";

export const Route = createFileRoute("/youth-activity-cancellations")({
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(windowsQuery);
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: YouthCancellations,
});

function YouthCancellations() {
  const { data } = useSuspenseQuery(windowsQuery);
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (form: FormData) => changeYouthCancellationWindow({ data: form }),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries(windowsQuery),
        invalidateYouthActivitySchedule(client),
      ]);
    },
  });
  return (
    <section className="grid gap-4">
      <Link to="/youth-activities/manage" className="w-fit underline">Manage youth activities</Link>
      <h1 className="font-display text-display-l">Youth activity cancellations</h1>
      {data.status !== "ready" ? <p>Your account doesn’t have access to manage activity cancellations.</p> : (
        <>
          <form className="rounded border border-rule bg-surface p-4" onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const input = new FormData(form);
            input.set("action", "add");
            mutation.mutate(input, { onSuccess: (result) => { if (result.success) form.reset(); } });
          }}>
            <fieldset disabled={mutation.isPending} className="grid gap-3">
              <legend className="font-display text-display-m">Add cancellation window</legend>
              <label className="grid gap-1">Reason <input name="reason" required className={fieldClass} /></label>
              <div className="flex flex-wrap gap-3">
                <label className="grid gap-1">Start date <input name="start_date" type="date" required className={fieldClass} /></label>
                <label className="grid gap-1">End date <input name="end_date" type="date" required className={fieldClass} /></label>
              </div>
              <fieldset className="grid gap-2">
                <legend className="font-body text-mono-label uppercase text-ink-muted">Classes</legend>
                <p className="text-body">Leave all boxes unchecked to cancel activities for every class.</p>
                {ACTIVITY_CLASSES.map((name) => <label key={name} className="flex gap-2">
                  <input name="group_names" type="checkbox" value={name} />{name}
                </label>)}
              </fieldset>
              <button className="w-fit rounded bg-accent px-3 py-2 text-paper">Save window</button>
            </fieldset>
          </form>
          {data.windows.length > 0 && (
            <ul className="grid gap-2">
              {data.windows.map((entry) => (
                <li key={entry.id} className="grid gap-2 rounded border border-rule bg-surface p-3">
                  <h2 className="font-display text-display-s">{entry.reason}</h2>
                  <p>{formatAnnouncementDate(entry.start_date)} through {formatAnnouncementDate(entry.end_date)}</p>
                  <p>{entry.group_names.join(", ") || "All classes"}</p>
                  <button className="w-fit underline" type="button" disabled={mutation.isPending} onClick={() => {
                    if (!window.confirm("Remove this window? Already cancelled activities will stay cancelled.")) return;
                    const form = new FormData();
                    form.set("action", "remove");
                    form.set("id", entry.id);
                    mutation.mutate(form);
                  }}>Remove window</button>
                </li>
              ))}
            </ul>
          )}
          {(mutation.isError || mutation.data?.error) && <p role="alert">{mutation.data?.error ?? "Could not save the cancellation."}</p>}
        </>
      )}
    </section>
  );
}
