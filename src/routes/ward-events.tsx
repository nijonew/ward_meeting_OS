import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import { GenerateForm } from "@/components/schedule/GenerateForm";
import { WardEventScheduleManager } from "@/components/schedule/WardEventScheduleManager";
import { changeWardEvent, getWardEventWorkspace } from "@/src/features/events/events.functions";

import { invalidateAdminGrid } from "@/src/features/admin/admin-grid-cache";
import { invalidateWardEventViews, wardEventWorkspaceKey } from "@/src/features/events/event-cache";

const workspaceQuery = queryOptions({ queryKey: wardEventWorkspaceKey, queryFn: () => getWardEventWorkspace() });
const fieldClass = "rounded border border-rule bg-paper px-3 py-2 text-base";

export const Route = createFileRoute("/ward-events")({
  loader: async ({ context }) => { await context.queryClient.fetchQuery(workspaceQuery); },
  component: WardEvents,
});

function WardEvents() {
  const { data } = useSuspenseQuery(workspaceQuery);
  const client = useQueryClient();
  const [confirm, setConfirm] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: (form: FormData) => changeWardEvent({ data: form }),
    onMutate: async (form) => {
      const status = form.get("action");
      if (status !== "published" && status !== "draft") return;
      await client.cancelQueries(workspaceQuery);
      const previous = client.getQueryData(workspaceQuery.queryKey);
      if (!previous) return;
      const id = form.get("id");
      const optimistic = client.setQueryData(workspaceQuery.queryKey, {
        ...previous, events: previous.events.map((event) => event.id === id ? { ...event, status } : event),
      });
      return { previous, optimistic };
    },
    onSettled: async (result, error, form, snapshot) => {
      if ((result?.error || error) && snapshot && client.getQueryData(workspaceQuery.queryKey) === snapshot.optimistic) {
        client.setQueryData(workspaceQuery.queryKey, snapshot.previous);
      }
      if (result?.success) setConfirm(null);
      if (String(form.get("action")).startsWith("rule-")) {
        await client.invalidateQueries(workspaceQuery);
      } else {
        await Promise.all([invalidateWardEventViews(client), invalidateAdminGrid(client, "ward_events")]);
      }
    },
  });

  async function save(action: string, form = new FormData(), id?: string) {
    form.set("action", action);
    if (id) form.set("id", id);
    try {
      return await change.mutateAsync(form);
    } catch {
      return { error: "Could not update ward events." };
    }
  }

  const action = change.variables?.get("action");

  return (
    <section className="grid gap-4">
      <Link to="/events" search={{ view: "ward" }} className="w-fit underline">Scheduled events</Link>
      <h1 className="font-display text-display-l">Ward events</h1>
      {!data.events.length ? <p>Nothing scheduled yet.</p> : (
        <ul className="grid gap-2">
          {data.events.map((event) => (
            <li key={event.id} className="grid gap-1 rounded border border-rule bg-surface p-3">
              <h2 className="font-display text-display-s">{event.title}</h2>
              <p>{formatAnnouncementDate(event.event_date)}{event.event_time ? ` · ${event.event_time.slice(0, 5)}` : ""}</p>
              {event.location && <p>{event.location}</p>}
              {event.notes && <p>{event.notes}</p>}
              {data.canManage && (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="capitalize">{event.status}</span>
                  <button type="button" disabled={change.isPending} className="underline"
                    onClick={() => void save(event.status === "published" ? "draft" : "published", undefined, event.id)}>
                    {event.status === "published" ? "Unpublish" : "Publish"}
                  </button>
                  {confirm === event.id ? (
                    <>
                      <button type="button" disabled={change.isPending} className="text-danger underline"
                        onClick={() => void save("delete", undefined, event.id)}>Confirm deletion</button>
                      <button type="button" disabled={change.isPending} className="underline" onClick={() => setConfirm(null)}>Go back</button>
                    </>
                  ) : (
                    <button type="button" disabled={change.isPending} className="text-danger underline" onClick={() => setConfirm(event.id)}>Delete</button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {data.canManage && (
        <>
          <form className="rounded border border-rule bg-surface p-4" onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            void save("add", new FormData(form)).then((result) => { if (result.success) form.reset(); });
          }}>
            <fieldset disabled={change.isPending} className="grid gap-3">
              <legend className="font-display text-display-m">Add ward event</legend>
              <label className="grid gap-1">Title <input name="title" className={fieldClass} required /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1">Date <input name="event_date" type="date" className={fieldClass} required /></label>
                <label className="grid gap-1">Time <input name="event_time" type="time" className={fieldClass} /></label>
              </div>
              <label className="grid gap-1">Location <input name="location" className={fieldClass} /></label>
              <label className="grid gap-1">Notes <textarea name="notes" className={fieldClass} rows={2} /></label>
              <button type="submit" className="w-fit rounded bg-accent px-4 py-2 text-paper">Add and publish</button>
            </fieldset>
          </form>
          <fieldset disabled={change.isPending} className="grid gap-4">
            <WardEventScheduleManager rules={data.rules} onAdd={(form) => save("rule-add", form)}
              onUpdate={(id, form) => save("rule-edit", form, id)}
              onDelete={(id) => save("rule-delete", undefined, id)}
              onToggle={(id, active) => save(active ? "rule-pause" : "rule-resume", undefined, id)} />
            <GenerateForm action={(_previous, form) => save("generate", form)} heading="Generate ward events"
              itemLabelSingular="event" itemLabelPlural="events" />
          </fieldset>
          {action !== "generate" && action !== "rule-add" && action !== "rule-edit" && (change.data?.error || change.isError) &&
            <p role="alert">{change.data?.error ?? "Could not update ward events."}</p>}
        </>
      )}
    </section>
  );
}
