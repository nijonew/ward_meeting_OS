import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { AGENDA_TIME_OPTIONS } from "@/lib/data/agenda-submission";
import { getAgendaSubmissionOptions, submitAgenda } from "@/src/features/submissions/agenda.functions";
import { meetingDashboardKey, meetingKey } from "@/src/features/meetings/meeting.queries";

const optionsQuery = queryOptions({ queryKey: ["agenda-submission-options"], queryFn: () => getAgendaSubmissionOptions() });
const fieldClass = "rounded border border-rule bg-surface px-3 py-2 text-base";

export const Route = createFileRoute("/submit/agenda-item")({
  loader: async ({ location, context }) => {
    const options = await context.queryClient.fetchQuery(optionsQuery);
    if (options.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  component: AgendaSubmission,
});

function AgendaSubmission() {
  const { data } = useSuspenseQuery(optionsQuery);
  const queryClient = useQueryClient();
  const [targets, setTargets] = useState([{ key: "first", slug: "", date: "" }]);
  const save = useMutation({
    mutationFn: (form: FormData) => submitAgenda({ data: form }),
    onSuccess: async (result) => {
      if (!result.meetingIds?.length) return;
      setTargets((rows) => result.failed.length
        ? rows.filter((row) => result.failed.some((target) => target.slug === row.slug && target.date === row.date))
        : [{ key: crypto.randomUUID(), slug: "", date: "" }]);
      await Promise.all([
        ...result.meetingIds.map((id) => queryClient.invalidateQueries({ queryKey: meetingKey(id) })),
        queryClient.invalidateQueries({ queryKey: ["calendar"] }),
        queryClient.invalidateQueries({ queryKey: meetingDashboardKey }),
      ]);
    },
  });
  const count = save.data?.meetingIds?.length ?? 0;
  return (
    <section className="grid gap-4">
      <h1 className="font-display text-3xl">Submit an agenda item</h1>
      {data.status !== "ready" || !data.options.length ? <p>None of the meetings you attend accept agenda items here.</p> : (
        <form className="grid max-w-lg gap-3" onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          save.mutate(new FormData(form), {
            onSuccess: (result) => { if (result.meetingIds?.length && !result.failed.length) form.reset(); },
          });
        }}>
          <fieldset disabled={save.isPending} className="grid gap-3">
            {targets.map((target) => (
              <div key={target.key} className="flex flex-wrap items-end gap-2 rounded border border-rule p-3">
                <label className="grid flex-1 gap-1">
                  Meeting type
                  <select name="meeting_type" className={fieldClass} required value={target.slug}
                    onChange={(event) => {
                      const slug = event.currentTarget.value;
                      setTargets((rows) => rows.map((row) => row.key === target.key ? { ...row, slug } : row));
                    }}>
                    <option value="">Choose a meeting</option>
                    {data.options.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
                  </select>
                </label>
                <label className="grid gap-1">
                  Meeting date
                  <input name="meeting_date" type="date" className={fieldClass} required value={target.date}
                    onChange={(event) => {
                      const date = event.currentTarget.value;
                      setTargets((rows) => rows.map((row) => row.key === target.key ? { ...row, date } : row));
                    }} />
                </label>
                {targets.length > 1 && <button type="button" className="underline"
                  onClick={() => setTargets((rows) => rows.filter((row) => row.key !== target.key))}>Remove</button>}
              </div>
            ))}
            <button type="button" className="justify-self-start underline"
              onClick={() => setTargets((rows) => [...rows, { key: crypto.randomUUID(), slug: "", date: "" }])}>Add another meeting</button>
            <label className="grid gap-1">
              Description
              <textarea name="description" className={fieldClass} rows={4} required />
            </label>
            <label className="grid gap-1">
              Time needed
              <select name="time_needed" className={fieldClass} defaultValue="">
                <option value="">Choose a time</option>
                {AGENDA_TIME_OPTIONS.map((time) => <option key={time}>{time}</option>)}
              </select>
            </label>
            <button className="justify-self-start rounded bg-accent px-3 py-2 text-paper">Submit agenda item</button>
          </fieldset>
          {count > 0 && <p role="status">Added to {count} {count === 1 ? "meeting" : "meetings"}.</p>}
          {(save.data?.failed?.length ?? 0) > 0 && <p role="alert">Could not add the item to the meetings still listed above.</p>}
          {(save.data?.error || save.isError) && <p role="alert">{save.data?.error ?? "Could not submit the agenda item."}</p>}
        </form>
      )}
    </section>
  );
}
