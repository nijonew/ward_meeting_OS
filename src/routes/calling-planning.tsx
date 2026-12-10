import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { CallingPlanningTable } from "@/components/calling-planning/CallingPlanningTable";
import { SearchableSelect } from "@/components/SearchableSelect";
import { formatCallingOptionLabel, type CallingPlanningRow } from "@/lib/data/calling-planning-shared";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import type { Meeting } from "@/lib/types";
import {
  addCallingChange, announceCallingChange, deleteCallingChange, duplicateCallingChange,
  getCallingPlanningOptions, getCallingPlanningRows, saveCallingChanges,
} from "@/src/features/callings/planning.functions";
import {
  callingPlanningOptionsQuery, callingPlanningRowsQuery, openCallingIdsQuery, refreshCallingPlanning,
} from "@/src/features/callings/planning.queries";

export const Route = createFileRoute("/calling-planning")({
  validateSearch: (search: Record<string, unknown>) => ({
    calling: typeof search.calling === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(search.calling)
      ? search.calling : undefined,
  }),
  loaderDeps: ({ search }) => ({ calling: search.calling }),
  loader: async ({ location, context, deps }) => {
    const options = await context.queryClient.fetchQuery(callingPlanningOptionsQuery);
    if (options.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
    if (options.status === "ready") await context.queryClient.ensureQueryData(callingPlanningRowsQuery(deps.calling));
  },
  component: CallingPlanning,
});

function CallingPlanning() {
  const { calling } = Route.useSearch();
  const { data } = useSuspenseQuery(callingPlanningOptionsQuery);
  return (
    <section className="grid gap-4">
      <h1 className="font-display text-display-l">Calling planning</h1>
      {data.status === "ready" ? <CallingGrid key={calling ?? "all"} options={data} calling={calling} />
        : <p>Your account doesn’t have access to manage calling planning.</p>}
    </section>
  );
}

type PlanningOptions = Extract<Awaited<ReturnType<typeof getCallingPlanningOptions>>, { status: "ready" }>;

function CallingGrid({ options, calling }: { options: PlanningOptions; calling?: string }) {
  const client = useQueryClient();
  const { data: rows } = useSuspenseQuery(callingPlanningRowsQuery(calling));
  const add = useMutation({
    mutationFn: async (data: FormData) => {
      const result = await addCallingChange({ data });
      if ("error" in result && result.error) throw new Error(result.error);
    },
    onSuccess: () => refreshCallingPlanning(client),
  });
  const callingName = options.callingOptions.find(({ id }) => id === calling)?.name;
  const ready = rows.filter((row) => !row.announced_meeting_id &&
    (row.calling_status === "to_announce" || row.release_status === "to_announce"));
  const selectOptions = options.callingOptions.map((option) => ({
    id: option.id, name: formatCallingOptionLabel(option), displayName: option.name,
  }));
  return (
    <>
      {callingName && <p>Filtered to {callingName}. <Link to="/calling-planning" search={{ calling: undefined }} className="underline">Show all callings</Link></p>}
      {options.canSeeRoster && <Link to="/callings" className="underline">Calling roster</Link>}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (!add.isPending) add.mutate(new FormData(event.currentTarget));
      }}>
        <label className="grid gap-1 text-body">
          Calling
          <SearchableSelect name="calling_id" options={selectOptions} defaultValue={calling ?? ""}
            placeholder="Choose a calling…" required className="rounded border border-rule p-2" />
        </label>
        <label className="grid gap-1 text-body">
          Date initiated
          <input type="date" name="date_initiated" defaultValue={options.today} className="rounded border border-rule p-2" />
        </label>
        <button type="submit" disabled={add.isPending} className="rounded border border-rule p-2">
          {add.isPending ? "Starting…" : "Start calling change"}
        </button>
        {add.isError && <p role="alert" className="text-danger">{add.error.message}</p>}
      </form>
      {rows.length === 0 && <p>No calling changes yet.</p>}
      <CallingPlanningTable
        rows={rows} callingFilter={calling} userId={options.userId}
        callingOptions={options.callingOptions} people={options.people}
        callingStatusOptions={options.callingStatusOptions} releaseStatusOptions={options.releaseStatusOptions}
        actions={{
          fetchRows: (data) => getCallingPlanningRows({ data }),
          fetchOpenIds: (ids) => client.fetchQuery(openCallingIdsQuery(ids)),
          add: (data) => addCallingChange({ data }),
          duplicate: (data) => duplicateCallingChange({ data }),
          save: (data) => saveCallingChanges({ data }),
          remove: (data) => deleteCallingChange({ data }),
          refresh: () => refreshCallingPlanning(client),
          staleTime: 30_000,
        }}
      />
      {ready.length > 0 && (
        <section className="grid gap-3">
          <h2 className="font-display text-display-m">Ready to announce</h2>
          {ready.map((row) => <AnnounceCalling key={row.id} row={row} meetings={options.meetings} />)}
        </section>
      )}
    </>
  );
}

function AnnounceCalling({ row, meetings }: { row: CallingPlanningRow; meetings: Pick<Meeting, "id" | "date">[] }) {
  const client = useQueryClient();
  const announce = useMutation({
    mutationFn: async (data: FormData) => {
      data.set("planning_id", row.id);
      return announceCallingChange({ data });
    },
    onSuccess: (result, data) => result.success ? refreshCallingPlanning(client, String(data.get("meeting_id"))) : undefined,
  });
  const candidateNeeded = row.calling_status === "to_announce" && row.candidate_person_ids.length !== 1;
  const releaseNeeded = row.release_status === "to_announce" && !row.release_person_id;
  const ready = (row.calling_status === "to_announce" && !candidateNeeded) ||
    (row.release_status === "to_announce" && !releaseNeeded);
  return (
    <article className="grid gap-2 rounded border border-rule p-4">
      <h3>{row.calling_name}</h3>
      {candidateNeeded && <p>Choose exactly one candidate before announcing the new calling.</p>}
      {releaseNeeded && <p>Choose the person being released before announcing the release.</p>}
      {ready && (meetings.length ? (
        <form className="flex flex-wrap gap-2" onSubmit={(event) => {
          event.preventDefault();
          if (!announce.isPending) announce.mutate(new FormData(event.currentTarget));
        }}>
          <select name="meeting_id" aria-label="Sacrament meeting" required defaultValue="" className="rounded border border-rule p-2">
            <option value="" disabled>Choose a meeting</option>
            {meetings.map(({ date, id }) => <option key={id} value={id}>{formatAnnouncementDate(date)}</option>)}
          </select>
          <button type="submit" disabled={announce.isPending} className="rounded border border-rule p-2">
            {announce.isPending ? "Adding…" : "Add to Sacrament Meeting"}
          </button>
        </form>
      ) : <p>No upcoming Sacrament Meetings.</p>)}
      {(announce.data?.error || announce.isError) && <p role="alert" className="text-danger">
        {announce.data?.error ?? "Could not add this calling change."}
      </p>}
    </article>
  );
}
