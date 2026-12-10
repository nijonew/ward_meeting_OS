import { HeaderActions } from "@/src/components/HeaderActions";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { ColumnResizeHandle } from "@/components/ColumnResizeHandle";
import { DragHandle } from "@/components/drag-reorder/DragHandle";
import { DragReorderGroup } from "@/components/drag-reorder/DragReorderGroup";
import { DualScrollbar } from "@/components/DualScrollbar";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import { gridColumnsFor } from "@/lib/data/rotation-grid-columns";
import type { GridRow, RotationMember, RotationRow } from "@/lib/data/rotation-workspace";
import { UNLISTED_CALLING_VALUE } from "@/lib/data/rotations-shared";
import { useResizableColumns } from "@/lib/hooks/use-resizable-columns";
import { useSortableRow } from "@/lib/hooks/use-sortable-row";
import { MEETING_TYPE_LABELS, type MeetingTypeSlug } from "@/lib/types";
import { changeRotation, getRotationGrid } from "@/src/features/rotations/rotations.functions";
import { refreshRotations, rotationGridQuery, rotationWorkspaceQuery } from "@/src/features/rotations/rotations.queries";
import { rotationSearch, type RotationCommand, type RotationGridEdit } from "@/src/features/rotations/rotations-shared";

export const Route = createFileRoute("/rotations")({
  validateSearch: rotationSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ location, context, deps }) => {
    const workspace = await context.queryClient.fetchQuery(rotationWorkspaceQuery);
    if (workspace.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
    if (workspace.status === "ready") await context.queryClient.fetchQuery(rotationGridQuery(deps));
  },
  component: Rotations,
});

const tabs = Object.entries(MEETING_TYPE_LABELS) as [MeetingTypeSlug, string][];
const labelFor = (key: string) => tabs.flatMap(([type]) => gridColumnsFor(type)).find((item) => item.key === key)?.label ?? key;

function useRotationChange() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (command: RotationCommand) => {
      const result = await changeRotation({ data: command });
      if (result.error) throw new Error(result.error);
      return result;
    },
    onSettled: async () => refreshRotations(client),
  });
}

function Rotations() {
  const { data } = useSuspenseQuery(rotationWorkspaceQuery);
  const search = Route.useSearch();
  const type = search.type ?? "sacrament-meeting";
  return (
    <section className="grid gap-5">
      <Link to="/meeting-planning" className="underline">Meeting planning</Link>
      <h1 className="font-display text-display-l">Assignment rotations</h1>
      {data.status === "ready" ? (
        <>
          <nav aria-label="Meeting type" className="flex flex-wrap gap-2">
            {tabs.map(([slug, label]) => (
              <Link key={slug} to="/rotations" search={{ ...search, type: slug }} aria-current={slug === type ? "page" : undefined}
                className={`rounded border border-rule px-3 py-2 ${slug === type ? "bg-ink text-paper" : ""}`}>{label}</Link>
            ))}
          </nav>
          <RotationGrid key={`${type}:${search.through ?? ""}`} search={search} type={type} userId={data.userId} />
          {data.rotations.length > 0 && (
            <section className="grid gap-3">
              <h2 className="font-display text-display-m">Rotation order</h2>
              {[...data.rotations].sort((a, b) => {
                const rank = (row: RotationRow) => tabs.findIndex(([, label]) => label === row.meeting_type_name);
                const typeRank = rank(a) - rank(b);
                const columns = gridColumnsFor(tabs[rank(a)]?.[0] ?? type);
                return typeRank || columns.findIndex(({ key }) => key === a.element_key) -
                  columns.findIndex(({ key }) => key === b.element_key);
              }).map((rotation) => (
                <RotationCard key={rotation.id} rotation={rotation} callings={data.callingsByType[rotation.meeting_type_id] ?? []} />
              ))}
            </section>
          )}
        </>
      ) : <p>Your account doesn’t have access to manage assignment rotations.</p>}
    </section>
  );
}

type GridData = Extract<Awaited<ReturnType<typeof getRotationGrid>>, { status: "ready" }>;

function RotationGrid({
  search, type, userId,
}: { search: ReturnType<typeof rotationSearch>; type: MeetingTypeSlug; userId: string }) {
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(rotationGridQuery(search));
  return data.status === "ready" ? (
    <section className="grid gap-3 rounded border border-rule bg-surface p-4">
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
        event.preventDefault();
        const through = new FormData(event.currentTarget).get("through");
        if (typeof through === "string") void navigate({ search: { ...search, through } });
      }}>
        <label className="grid gap-1">Through
          <input name="through" type="date" min={data.today} defaultValue={data.through} required className="rounded border border-rule p-2" />
        </label>
        <button type="submit" className="rounded border border-rule p-2">Update range</button>
      </form>
      {data.rows.length ? <AssignmentGrid data={data} type={type} userId={userId} /> : <p>No meetings in this range.</p>}
      {type === "sacrament-meeting" && <PushAssignments label="Fill presiding and conducting" today={data.today} />}
    </section>
  ) : null;
}

function AssignmentGrid({ data, type, userId }: { data: GridData; type: MeetingTypeSlug; userId: string }) {
  const [edits, setEdits] = useState<Record<string, RotationGridEdit>>({});
  const save = useRotationChange();
  const { widths, resizeColumn, resetColumn } = useResizableColumns<string>(
    `rotations-grid-column-widths::${type}`, Object.fromEntries(data.columns.map(({ key }) => [key, 180])), userId,
  );

  function editCell(row: GridRow, role: string, value: string) {
    const key = `${row.meetingId}::${role}`;
    const cell = row.cells[role];
    setEdits((previous) => {
      const next = { ...previous };
      if (value === cell.callingId) delete next[key];
      else next[key] = {
        meeting_id: row.meetingId, role, calling_id: value || null,
        expected_person_id: previous[key] ? previous[key].expected_person_id : cell.assignedToId,
      };
      return next;
    });
  }

  return (
    /* id + the button's matching `form="..."` below: this is the one save
       button here that really is a form submit, and a portal into the header
       takes it out of the <form>. The HTML form attribute re-associates them
       across the tree, which is exactly what it is for. */
    <form id="assignment-grid" className="grid gap-2" onSubmit={(event) => {
      event.preventDefault();
      if (save.isPending || !Object.keys(edits).length) return;
      save.mutate({ action: "save", type, edits: Object.values(edits) }, { onSuccess: () => setEdits({}) });
    }}>
      <DualScrollbar>
        <table className="table-fixed text-body" style={{ width: 145 + data.columns.reduce((sum, { key }) => sum + (widths[key] ?? 180), 0) }}>
          <colgroup>
            <col style={{ width: 145 }} />
            {data.columns.map(({ key }) => <col key={key} style={{ width: widths[key] ?? 180 }} />)}
          </colgroup>
          <thead><tr>
            <th className="p-2 text-left">Meeting</th>
            {data.columns.map(({ key, label, eligibleCallings }) => (
              <th key={key} className="relative p-2 text-left">
                {label}
                {!eligibleCallings.length && <span className="block text-caption text-ink-muted">No eligible callings</span>}
                <ColumnResizeHandle onResize={(delta) => resizeColumn(key, delta, 115)} onReset={() => resetColumn(key)} />
              </th>
            ))}
          </tr></thead>
          <tbody>
            {data.rows.map((row) => (
              <tr key={row.meetingId} className="border-t border-rule-strong/40 even:bg-accent-soft">
                <th scope="row" className="p-2 text-left font-normal">{formatAnnouncementDate(row.date)}</th>
                {data.columns.map(({ key, label, eligibleCallings }) => {
                  const cell = row.cells[key];
                  const draft = edits[`${row.meetingId}::${key}`];
                  const value = draft ? draft.calling_id ?? "" : cell.callingId;
                  return (
                    <td key={key} className="p-2">
                      <select aria-label={`${label}, ${formatAnnouncementDate(row.date)}`} value={value} disabled={save.isPending}
                        onChange={(event) => editCell(row, key, event.currentTarget.value)}
                        className="w-full rounded border border-rule bg-paper p-2">
                        <option value="">Unassigned</option>
                        {cell.callingId === UNLISTED_CALLING_VALUE && <option value={UNLISTED_CALLING_VALUE}>Assigned outside this rotation</option>}
                        {draft?.calling_id && !eligibleCallings.some(({ id }) => id === draft.calling_id) &&
                          <option value={draft.calling_id}>Calling no longer eligible</option>}
                        {eligibleCallings.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                      </select>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </DualScrollbar>
      <HeaderActions>
        <button type="submit" form="assignment-grid" disabled={save.isPending || !Object.keys(edits).length}
          className="w-fit rounded bg-accent px-4 py-2 text-paper disabled:opacity-50">
          {save.isPending ? "Saving…" : "Save changes"}
        </button>
      </HeaderActions>
      {save.isError && <p role="alert" className="text-danger">{save.error.message}</p>}
      {save.isSuccess && !Object.keys(edits).length && <p role="status">
        {save.data.clearedVacant ? `Saved. Vacant callings left ${save.data.clearedVacant} assignments empty.` : "Saved."}
      </p>}
    </form>
  );
}

function PushAssignments({ label, rotationId, today }: { label: string; rotationId?: string; today?: string }) {
  const change = useRotationChange();
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
      event.preventDefault();
      if (change.isPending) return;
      const date = new FormData(event.currentTarget).get("from_date");
      if (typeof date !== "string" || !date) return;
      change.mutate(rotationId ? { action: "push", rotationId, date } : { action: "fixed", date });
    }}>
      <label className="grid gap-1 text-body">Replace assignments starting
        <input type="date" name="from_date" min={today} required className="rounded border border-rule p-2" />
      </label>
      <button type="submit" disabled={change.isPending} className="rounded border border-rule p-2">
        {change.isPending ? "Filling…" : label}
      </button>
      {change.isError && <p role="alert" className="w-full text-danger">{change.error.message}</p>}
      {change.isSuccess && <p role="status" className="w-full">
        Filled {change.data.filled ?? 0} {rotationId ? "meetings" : "roles"}.
        {change.data.overwritten ? ` Replaced ${change.data.overwritten} existing assignments.` : ""}
        {change.data.skippedVacant ? ` Skipped ${change.data.skippedVacant} vacant callings.` : ""}
        {change.data.skippedAmbiguous ? ` Skipped ${change.data.skippedAmbiguous} callings with multiple holders.` : ""}
      </p>}
    </form>
  );
}

function RotationCard({ rotation, callings }: { rotation: RotationRow; callings: { id: string; name: string }[] }) {
  const client = useQueryClient();
  const change = useRotationChange();
  const reorder = useMutation({
    mutationFn: async (ids: string[]) => {
      const result = await changeRotation({ data: { action: "reorder", rotationId: rotation.id, ids } });
      if (result.error) throw new Error(result.error);
    },
    onMutate: async (ids) => {
      await client.cancelQueries(rotationWorkspaceQuery);
      const previous = client.getQueryData(rotationWorkspaceQuery.queryKey);
      client.setQueryData(rotationWorkspaceQuery.queryKey, (current) => current?.status === "ready" ? {
        ...current,
        rotations: current.rotations.map((row) => row.id === rotation.id ? {
          ...row,
          members: ids.flatMap((id) => {
            const member = row.members.find((candidate) => candidate.id === id);
            return member ? [member] : [];
          }),
        } : row),
      } : current);
      return previous;
    },
    onError: (_, _ids, previous) => {
      if (!previous || previous.status !== "ready") return;
      const saved = previous.rotations.find(({ id }) => id === rotation.id);
      if (!saved) return;
      client.setQueryData(rotationWorkspaceQuery.queryKey, (current) => current?.status === "ready" ? {
        ...current, rotations: current.rotations.map((row) => row.id === saved.id ? saved : row),
      } : current);
    },
    onSettled: () => refreshRotations(client),
  });
  const available = callings.filter(({ id }) => !rotation.members.some(({ calling_id }) => calling_id === id));
  const busy = change.isPending || reorder.isPending;
  const nextUp = rotation.members[rotation.next_index % Math.max(rotation.members.length, 1)];
  return (
    <article className="grid gap-3 rounded border border-rule bg-surface p-4">
      <div>
        <h3 className="font-display text-display-s">{labelFor(rotation.element_key)}</h3>
        <p className="text-body text-ink-muted">{rotation.meeting_type_name}</p>
      </div>
      {nextUp && <p className="text-body">Next up: {nextUp.display_label}</p>}
      {rotation.eligibility_source !== "manual" && (
        <button type="button" disabled={busy} className="w-fit underline"
          onClick={() => change.mutate({ action: "sync", rotationId: rotation.id })}>
          Sync from {rotation.eligibility_source === "calling_names" ? "callings" : "standing attendees"}
        </button>
      )}
      {rotation.members.length > 0 ? (
        <DragReorderGroup optimistic={false} ids={rotation.members.map(({ id }) => id)}
          onReorder={(ids) => { if (!busy) reorder.mutate(ids); }}>
          {(ids) => <ul className="grid gap-2">
            {ids.map((id) => {
              const member = rotation.members.find((row) => row.id === id);
              return member && <RotationMemberRow key={id} member={member} disabled={busy}
                onRemove={() => change.mutate({ action: "remove", rotationId: rotation.id, memberId: id })} />;
            })}
          </ul>}
        </DragReorderGroup>
      ) : <p>No members in this rotation.</p>}
      {available.length > 0 && (
        <form className="flex gap-2" onSubmit={(event) => {
          event.preventDefault();
          const callingId = new FormData(event.currentTarget).get("calling");
          if (typeof callingId === "string" && callingId && !busy) change.mutate({ action: "add", rotationId: rotation.id, callingId });
        }}>
          <select name="calling" aria-label="Calling to add" required defaultValue="" className="rounded border border-rule p-2">
            <option value="" disabled>Choose a calling</option>
            {available.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
          <button type="submit" disabled={busy} className="rounded border border-rule p-2">Add</button>
        </form>
      )}
      {(change.isError || reorder.isError) && <p role="alert" className="text-danger">{change.error?.message ?? reorder.error?.message}</p>}
      {rotation.members.length > 0 && <PushAssignments label="Fill upcoming meetings" rotationId={rotation.id} />}
    </article>
  );
}

function RotationMemberRow({ member, disabled, onRemove }: { member: RotationMember; disabled: boolean; onRemove: () => void }) {
  const { rowProps, handleProps } = useSortableRow(member.id);
  return (
    <li {...rowProps} className="flex items-center gap-2 rounded border border-rule p-2">
      <DragHandle {...handleProps} disabled={disabled} />
      <span className="flex-1">{member.display_label}</span>
      <button type="button" disabled={disabled} onClick={onRemove} className="text-danger">Remove</button>
    </li>
  );
}
