import { meetingDashboardKey } from "@/src/features/meetings/meeting.queries";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { SPECIAL_FORMATS } from "@/lib/data/sacrament-constants";
import { createPlannedMeeting, getMeetingCreationOptions } from "@/src/features/meetings/create-meeting.functions";

const optionsQuery = queryOptions({
  queryKey: ["meeting-creation-options"],
  queryFn: () => getMeetingCreationOptions(),
});
const fieldClass = "rounded border border-rule bg-paper px-3 py-2 text-base";

export const Route = createFileRoute("/meetings/new")({
  loader: async ({ location, context }) => {
    const options = await context.queryClient.fetchQuery(optionsQuery);
    if (options.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
  },
  head: () => ({ meta: [{ title: "New meeting" }] }),
  component: NewMeeting,
});

function NewMeeting() {
  const { data } = useSuspenseQuery(optionsQuery);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [typeId, setTypeId] = useState("");
  const create = useMutation({
    mutationFn: (form: FormData) => createPlannedMeeting({ data: form }),
    onSuccess: async (result) => {
      if (!result.id) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: meetingDashboardKey }),
        queryClient.invalidateQueries({ queryKey: ["calendar"] }),
      ]);
      await navigate({ to: "/meetings/$id/planning", params: { id: result.id } });
    },
  });
  const types = data.status === "ready" ? data.types : [];
  const sacrament = types.some((type) => type.id === typeId && type.slug === "sacrament-meeting");

  return (
    <section className="grid gap-4">
      <Link to="/dashboard" search={{ type: undefined, readonly: undefined, past: undefined }} className="w-fit underline">Meetings</Link>
      <h1 className="font-display text-3xl">New meeting</h1>
      {!types.length ? <p>You can’t create meetings with this account.</p> : (
        <form className="max-w-lg" onSubmit={(event) => {
          event.preventDefault();
          create.mutate(new FormData(event.currentTarget));
        }}>
          <fieldset className="grid gap-3" disabled={create.isPending}>
            <label className="grid gap-1">Meeting type
              <select className={fieldClass} name="meeting_type_id" required value={typeId} onChange={(event) => setTypeId(event.currentTarget.value)}>
                <option value="">Choose a meeting type</option>
                {types.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label className="grid gap-1">Date <input className={fieldClass} name="date" type="date" required /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1">Time <input className={fieldClass} name="time_of_day" type="time" /></label>
              <label className="grid gap-1">Duration (minutes)
                <input className={fieldClass} name="duration_minutes" type="number" min={5} max={1440} step={5} />
              </label>
            </div>
            {sacrament && (
              <label className="grid gap-1">Meeting format
                <select className={fieldClass} name="special_format" defaultValue="standard">
                  {SPECIAL_FORMATS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            )}
            <button className="w-fit rounded bg-accent px-4 py-2 text-paper">{create.isPending ? "Creating meeting…" : "Create meeting"}</button>
          </fieldset>
          {(create.isError || create.data?.error) && <p role="alert">{create.data?.error ?? "Could not create the meeting."}</p>}
          {create.data?.existingId && <Link to="/meetings/$id/planning" params={{ id: create.data.existingId }}
            className="underline">Open existing meeting</Link>}
        </form>
      )}
    </section>
  );
}
