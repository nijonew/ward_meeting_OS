import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { MEETING_TYPE_LABELS } from "@/lib/types";
import { changeCancellationWindow, getCancellationWindows } from "@/src/features/meetings/meeting-cancellations.functions";
import { meetingDashboardKey } from "@/src/features/meetings/meeting.queries";

const windowsQuery = queryOptions({ queryKey: ["meeting-cancellations"], queryFn: () => getCancellationWindows() });
const dates = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const fieldClass = "rounded border border-rule bg-paper px-3 py-2 text-base";

export const Route = createFileRoute("/meeting-cancellations")({
  loader: async ({ location, context }) => {
    const data = await context.queryClient.fetchQuery(windowsQuery);
    if (data.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  head: () => ({ meta: [{ title: "Meeting cancellations" }] }),
  component: MeetingCancellations,
});

function MeetingCancellations() {
  const { data } = useSuspenseQuery(windowsQuery);
  const client = useQueryClient();
  const [removeId, setRemoveId] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: (form: FormData) => changeCancellationWindow({ data: form }),
    onSettled: async (result, _error, form) => {
      if (result?.success) setRemoveId(null);
      const invalidations = [client.invalidateQueries(windowsQuery)];
      if (form.get("action") === "add") {
        for (const queryKey of [meetingDashboardKey, ["calendar"], ["meetings"], ["home", "public-program"], ["teaching-schedules"], ["teaching-grid"]]) {
          invalidations.push(client.invalidateQueries({ queryKey }));
        }
      }
      await Promise.all(invalidations);
    },
  });

  return (
    <section className="grid gap-4">
      <Link to="/dashboard" search={{ type: undefined, readonly: undefined, past: undefined }} className="w-fit underline">Meetings</Link>
      <h1 className="font-display text-3xl">Meeting cancellations</h1>
      {data.status !== "ready" ? <p>You can’t manage cancellation windows with this account.</p> : (
        <>
          <form className="rounded border border-rule bg-surface p-4" onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const input = new FormData(form);
            input.set("action", "add");
            change.mutate(input, { onSuccess: (result) => { if (result.success) form.reset(); } });
          }}>
            <fieldset disabled={change.isPending} className="grid gap-3">
              <legend className="font-display text-xl">Add cancellation window</legend>
              <div className="flex flex-wrap gap-3">
                <label className="grid gap-1">Start date <input className={fieldClass} name="start_date" type="date" required /></label>
                <label className="grid gap-1">End date <input className={fieldClass} name="end_date" type="date" required /></label>
              </div>
              <label className="grid gap-1">Reason <input className={fieldClass} name="reason" required /></label>
              <fieldset className="grid gap-2">
                <legend>Cancel during this window</legend>
                {Object.entries(MEETING_TYPE_LABELS).map(([slug, name]) => (
                  <label key={slug} className="flex items-center gap-2"><input type="checkbox" name="meeting_type_slugs" value={slug} />{name}</label>
                ))}
                <label className="flex items-center gap-2"><input type="checkbox" name="cancel_youth_activities" />Youth activities</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="cancel_second_hour_classes" />Second-hour classes</label>
              </fieldset>
              <button className="w-fit rounded bg-accent px-4 py-2 text-paper">{change.isPending ? "Saving…" : "Save window"}</button>
            </fieldset>
          </form>
          {(change.isError || change.data?.error) && <p role="alert">{change.data?.error ?? "Could not update cancellations."}</p>}
          {change.data?.warning && <p role="status">{change.data.warning}</p>}
          {data.windows.length > 0 && (
            <ul className="grid gap-2">
              {data.windows.map((window) => {
                const targets = [
                  ...window.meeting_type_slugs.map((slug) => MEETING_TYPE_LABELS[slug]),
                  ...(window.cancel_youth_activities ? ["Youth activities"] : []),
                  ...(window.cancel_second_hour_classes ? ["Second-hour classes"] : []),
                ];
                return (
                  <li key={window.id} className="grid gap-2 rounded border border-rule bg-surface p-3">
                    <h2 className="font-semibold">{window.reason}</h2>
                    <p>{dates.formatRange(new Date(window.start_date), new Date(window.end_date))}</p>
                    <p>{targets.join(", ")}</p>
                    {removeId === window.id ? (
                      <div className="grid gap-2">
                        <p>Meetings, activities, and classes already cancelled will stay cancelled.</p>
                        <div className="flex gap-3">
                          <button type="button" className="text-danger underline" disabled={change.isPending} onClick={() => {
                            const form = new FormData();
                            form.set("action", "remove");
                            form.set("window_id", window.id);
                            change.mutate(form);
                          }}>Remove window</button>
                          <button type="button" className="underline" disabled={change.isPending} onClick={() => setRemoveId(null)}>Go back</button>
                        </div>
                      </div>
                    ) : (
                      <button type="button" className="w-fit underline" disabled={change.isPending} onClick={() => setRemoveId(window.id)}>Remove</button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
