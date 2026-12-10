import { PersonOrGuestField } from "@/components/planning/PersonOrGuestField";
import { CollaborativeFields } from "./collaborative-fields";
import { TemplatePane } from "./template-pane";
import type { ReactNode } from "react";
import { DragReorderGroup } from "@/components/drag-reorder/DragReorderGroup";
import { DragHandle } from "@/components/drag-reorder/DragHandle";
import { useSortableRow } from "@/lib/hooks/use-sortable-row";
import { reorderProgram } from "./optimistic-program-order";
import { ConductingRowList } from "@/components/planning/ConductingRowList";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, Navigate } from "@tanstack/react-router";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import { addCollaborativeActionItem, editCollaborativeAgendaStructure, saveCollaborativeNotes, saveCollaborativeReviewOrder, setCollaborativeActionItem, updateCollaborativeAgenda, type CollaborativeAgendaUpdate } from "./collaborative.functions";
import { invalidateAgendaGrids, invalidateAgendaViews } from "./meeting-cache";
import { collaborativeQuery, meetingKey } from "./meeting.queries";

export function CollaborativeMeeting({ id, planning = false }: { id: string; planning?: boolean }) {
  const queryClient = useQueryClient();
  const query = collaborativeQuery(id);
  const { data } = useSuspenseQuery(query);
  const save = useMutation({
    mutationFn: (form: FormData) => saveCollaborativeNotes({ data: form }),
    onSuccess: async (result) => {
      if (result.success) await queryClient.invalidateQueries({ queryKey: meetingKey(id) });
    },
  });

  const add = useMutation({
    mutationFn: async (form: FormData) => {
      const result = await addCollaborativeActionItem({ data: form });
      if (result.error) throw new Error(result.error);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: meetingKey(id) }),
  });

  const structure = useMutation({
    mutationFn: (input: Parameters<typeof editCollaborativeAgendaStructure>[0]["data"]) =>
      editCollaborativeAgendaStructure({ data: input }),
    onMutate: async (input) => {
      if (input.action !== "reorder") return;
      await queryClient.cancelQueries({ queryKey: query.queryKey, exact: true });
      const previous = queryClient.getQueryData(query.queryKey);
      if (previous?.status !== "ready") return;
      const updated = queryClient.setQueryData<typeof previous>(query.queryKey, {
        ...previous, agenda: reorderProgram(previous.agenda, input.order),
      });
      return { previous, updated };
    },
    onSettled: async (result, error, _input, snapshot) => {
      if ((error || result?.error) && snapshot && queryClient.getQueryData(query.queryKey) === snapshot.updated) {
        queryClient.setQueryData(query.queryKey, snapshot.previous);
      }
      await Promise.all([invalidateAgendaViews(queryClient, [id]), invalidateAgendaGrids(queryClient)]);
    },
  });

  const reviewOrder = useMutation({
    mutationFn: async (input: Parameters<typeof saveCollaborativeReviewOrder>[0]["data"]) => {
      const result = await saveCollaborativeReviewOrder({ data: input });
      if (result.error) throw new Error(result.error);
    },
    onMutate: async ({ order }) => {
      await queryClient.cancelQueries({ queryKey: query.queryKey, exact: true });
      const previous = queryClient.getQueryData(query.queryKey);
      if (previous?.status !== "ready") return;
      const updated = queryClient.setQueryData<typeof previous>(query.queryKey, {
        ...previous, review: { ...previous.review, items: reorderProgram(previous.review.items, order) },
      });
      return { previous, updated };
    },
    onSettled: async (_result, error, _input, snapshot) => {
      if (error && snapshot && queryClient.getQueryData(query.queryKey) === snapshot.updated) {
        queryClient.setQueryData(query.queryKey, snapshot.previous);
      }
      await queryClient.invalidateQueries({ queryKey: query.queryKey });
    },
  });

  const toggle = useMutation({
    mutationFn: (input: { meetingId: string; itemId: string; completed: boolean }) => setCollaborativeActionItem({ data: input }),
    onMutate: async ({ itemId, completed }) => {
      await queryClient.cancelQueries({ queryKey: query.queryKey, exact: true });
      const previous = queryClient.getQueryData(query.queryKey);
      if (previous?.status !== "ready") return;
      const updated = queryClient.setQueryData<typeof previous>(query.queryKey, {
        ...previous,
        actionItems: previous.actionItems.map((item) => item.id === itemId ? { ...item, completed } : item),
      });
      return { previous, updated };
    },
    onSettled: async (result, error, _variables, snapshot) => {
      if ((error || result?.error) && snapshot && queryClient.getQueryData(query.queryKey) === snapshot.updated) {
        queryClient.setQueryData(query.queryKey, snapshot.previous);
      }
      await queryClient.invalidateQueries({ queryKey: meetingKey(id) });
    },
  });

  const updateAgenda = useMutation({
    mutationFn: (input: CollaborativeAgendaUpdate) => updateCollaborativeAgenda({ data: input }),
    onMutate: async (update) => {
      await queryClient.cancelQueries({ queryKey: query.queryKey, exact: true });
      const previous = queryClient.getQueryData(query.queryKey);
      if (previous?.status !== "ready") return;
      const updated = queryClient.setQueryData<typeof previous>(query.queryKey, {
        ...previous,
        agenda: previous.agenda.map((item) => {
          if (item.id !== update.itemId) return item;
          return update.field === "notes"
            ? { ...item, notes: update.value.trim() || null }
            : { ...item, status: update.value };
        }),
      });
      return { previous, updated };
    },
    onSettled: async (result, error, _variables, snapshot) => {
      if ((error || result?.error) && snapshot && queryClient.getQueryData(query.queryKey) === snapshot.updated) {
        queryClient.setQueryData(query.queryKey, snapshot.previous);
      }
      await Promise.all([invalidateAgendaViews(queryClient, [id]), invalidateAgendaGrids(queryClient)]);
    },
  });

  if (data.status === "signed-out") return <Navigate to="/login" search={{ error: undefined }} />;
  if (data.status === "sacrament-open") return <Link to="/meetings/$id/planning" params={{ id }}>Meeting planning</Link>;
  if (data.status === "sacrament-archive") return (
    <section className="grid gap-4">
      <header>
        <h1 className="font-display text-display-l">{data.script.meetingTitle}</h1>
        <p>{formatAnnouncementDate(data.script.meetingDate)}. {data.cancelled ? "Cancelled" : "Archived"}</p>
      </header>
      <ConductingRowList rows={data.script.rows} />
    </section>
  );
  if (data.status === "sacrament") return <Link to="/meetings/$id/public" params={{ id }}>Public program</Link>;
  if (data.status !== "ready") return <p>This meeting isn’t available to view.</p>;

  const { meeting, notes } = data;
  const canReorder = planning && data.canManageAgenda;
  const agendaIds = data.agenda.map(({ id }) => id);
  const items = new Map(data.agenda.map((item) => [item.id, item]));
  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-display-l">{meeting.title}</h1>
        <p>{formatAnnouncementDate(meeting.date)}{meeting.cancelled && " · Cancelled"}</p>
      </div>
      {data.canPlan && meeting.stage !== "archived" && !planning && (
        <Link className="underline" to="/meetings/$id/planning" params={{ id }}>Planning</Link>
      )}
      {planning && data.canPlan && meeting.stage !== "archived" && <TemplatePane id={id} />}
      <CollaborativeFields id={id} agenda={data.agendaFields} planning={planning} />
      {(data.review.items.length > 0 || reviewOrder.isError) && (
        <section className="grid gap-2">
          <h2 className="font-display text-display-m">Announcements to review</h2>
          <DragReorderGroup ids={data.review.items.map(({ id }) => id)} optimistic={false} onReorder={(order) => {
            if (planning && data.canPlan && meeting.stage !== "archived" && !reviewOrder.isPending) {
              reviewOrder.mutate({
                meetingId: id, order, expected: data.review.items.map(({ id }) => id), version: data.review.version,
              });
            }
          }}>
            {() => <ul className="grid gap-2">
              {data.review.items.map((item) =>
                <AgendaListItem key={item.id} id={item.id} canReorder={planning && data.canPlan && meeting.stage !== "archived"} busy={reviewOrder.isPending}>
                  {item.title}
                </AgendaListItem>)}
            </ul>}
          </DragReorderGroup>
          {reviewOrder.isError && <p role="alert">{reviewOrder.error.message}</p>}
        </section>
      )}
      {data.previousMinutes && (
        <section className="grid gap-2">
          <h2 className="font-display text-display-m">Previous meeting minutes</h2>
          <p>{formatAnnouncementDate(data.previousMinutes.date)}</p>
          <p className="whitespace-pre-wrap">{data.previousMinutes.text}</p>
        </section>
      )}
      <section className="grid gap-2">
        <h2 className="font-display text-display-m">Agenda items</h2>
        <Link className="w-fit underline" to="/submit/agenda-item">Submit an agenda item</Link>
        {canReorder && data.pastAgenda.length > 0 && (
          <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
            event.preventDefault();
            const sourceId = new FormData(event.currentTarget).get("source");
            if (typeof sourceId === "string" && sourceId && !structure.isPending) {
              structure.mutate({ meetingId: id, action: "carry", sourceId });
            }
          }}>
            <label className="grid min-w-0 flex-1 gap-1">Past agenda item
              <select name="source" required defaultValue="" className="w-full rounded border border-rule bg-surface px-2 py-2">
                <option value="">Choose an item</option>
                {data.pastAgenda.map(({ id, title, date }) =>
                  <option value={id} key={id}>{title}{date ? `, ${formatAnnouncementDate(date)}` : ""}</option>)}
              </select>
            </label>
            <button type="submit" disabled={structure.isPending} className="rounded border border-rule p-2">Copy to this agenda</button>
          </form>
        )}
        {(structure.data?.error || structure.isError) &&
          <p role="alert" className="text-danger">{structure.data?.error ?? "Could not update the agenda."}</p>}
        {!agendaIds.length ? <p>No agenda items.</p> : (
          <DragReorderGroup ids={agendaIds} optimistic={false} onReorder={(order) => {
            if (canReorder && !structure.isPending) structure.mutate({ meetingId: id, action: "reorder", expected: agendaIds, order });
          }}>
            {(order) => <ul className="grid gap-2">
              {order.map((itemId) => {
                const item = items.get(itemId);
                if (!item) return null;
                return <AgendaListItem key={item.id} id={item.id} canReorder={canReorder} busy={structure.isPending}>
                  <h3 className="font-display text-display-s">{item.title}</h3>
                  {item.body && <p className="whitespace-pre-wrap">{item.body}</p>}
                  {planning && data.canChangeAgendaStatus && (
                    <div className="flex flex-wrap gap-3">
                      {(["published", "archived"] as const).map((status) => (
                        <button key={status} className="underline" type="button"
                          disabled={updateAgenda.isPending || item.status === status}
                          onClick={() => updateAgenda.mutate({ meetingId: id, itemId: item.id, field: "status", value: status })}>
                          {status === "published" ? "Publish" : "Archive"}
                        </button>
                      ))}
                    </div>
                  )}
                  {data.canEditNotes ? (
                    <form className="grid gap-2" onSubmit={(event) => {
                      event.preventDefault();
                      const value = new FormData(event.currentTarget).get("notes");
                      if (typeof value === "string") {
                        updateAgenda.mutate({ meetingId: id, itemId: item.id, field: "notes", value });
                      }
                    }}>
                      <label className="grid gap-1">
                        Discussion notes
                        <textarea name="notes" className="rounded border border-rule bg-surface px-2 py-2" defaultValue={item.notes ?? ""} />
                      </label>
                      <button className="justify-self-start underline" disabled={updateAgenda.isPending}>Save discussion notes</button>
                    </form>
                  ) : item.notes && <p className="whitespace-pre-wrap">{item.notes}</p>}
                  {updateAgenda.variables?.itemId === item.id && (updateAgenda.data?.error || updateAgenda.isError) && (
                    <p role="alert">{updateAgenda.data?.error ?? "Could not update this agenda item."}</p>
                  )}
                </AgendaListItem>;
              })}
            </ul>}
          </DragReorderGroup>
        )}
      </section>
      {data.canReadNotes && (
        <section className="grid gap-2">
          <h2 className="font-display text-display-m">{data.bishopric ? "Minutes" : "Council notes"}</h2>
          {data.canEditNotes ? (
            <form className="grid gap-3" onSubmit={(event) => {
              event.preventDefault();
              save.mutate(new FormData(event.currentTarget));
            }}>
              <input type="hidden" name="meeting_id" value={id} />
              <label className="grid gap-1">
                {data.bishopric ? "Meeting minutes" : "Meeting notes"}
                <textarea className="rounded border border-rule bg-surface px-2 py-2" name="notes" rows={6} defaultValue={notes?.notes ?? ""} />
              </label>
              <label className="grid gap-1">
                Next meeting
                <input className="rounded border border-rule bg-surface px-2 py-2" type="date" name="next_meeting_date" defaultValue={notes?.next_meeting_date ?? ""} />
              </label>
              <button className="justify-self-start rounded bg-accent px-3 py-1 text-paper" disabled={save.isPending}>Save notes</button>
              {(save.isError || save.data?.error) && <p role="alert">{save.data?.error ?? "Could not save notes."}</p>}
              {save.data?.success && <p role="status">Saved</p>}
            </form>
          ) : (
            <div className="grid gap-2">
              <p className="whitespace-pre-wrap">{notes?.notes || "No notes."}</p>
              {notes?.next_meeting_date && <p>Next meeting {formatAnnouncementDate(notes.next_meeting_date)}</p>}
            </div>
          )}
        </section>
      )}
      {(data.actionItems.length > 0 || (data.canEditNotes && data.bishopric)) && (
        <section className="grid gap-2">
          <h2 className="font-display text-display-m">Action items</h2>
          {data.canEditNotes && data.bishopric && (
            <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              if (!add.isPending) add.mutate(new FormData(form), { onSuccess: () => form.reset() });
            }}>
              <input name="meeting_id" type="hidden" value={id} />
              <label className="grid min-w-0 flex-1 gap-1">Action item
                <input name="description" required maxLength={2000} className="w-full rounded border border-rule bg-surface px-2 py-2" />
              </label>
              {/* assigned_to_id is a plain FK to people (deliberately a single
                  person, not an organization -- see the 2026-09-08 decision),
                  so no write-in. */}
              <PersonOrGuestField label="Assigned to" personField="assigned_to_id" personValue=""
                people={data.assignees} className="grid min-w-0 flex-1 gap-1" />
              <label className="grid min-w-0 flex-1 gap-1">Due date
                <input name="due_date" type="date" className="w-full rounded border border-rule bg-surface px-2 py-2" />
              </label>
              <button type="submit" disabled={add.isPending} className="rounded border border-rule p-2">Add action item</button>
              {add.isError && <p role="alert" className="text-danger">{add.error.message}</p>}
            </form>
          )}
          <ul className="list-disc pl-5">
            {data.actionItems.map((item) => (
              <li key={item.id}>
                {data.canEditNotes ? (
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={item.completed} disabled={toggle.isPending}
                      onChange={(event) => toggle.mutate({ meetingId: id, itemId: item.id, completed: event.currentTarget.checked })} />
                    {item.description}
                  </label>
                ) : <>{item.description}{item.completed && " · Completed"}</>}
                {(item.assignee || item.due_date) && <p className="text-body text-ink-muted">
                  {[item.assignee, item.due_date && `Due ${formatAnnouncementDate(item.due_date)}`].filter(Boolean).join(", ")}
                </p>}
              </li>
            ))}
          </ul>
          {(toggle.data?.error || toggle.isError) && <p role="alert">{toggle.data?.error ?? "Could not update this action item."}</p>}
        </section>
      )}
    </section>
  );
}


function AgendaListItem({ id, canReorder, busy, children }: {
  id: string; canReorder: boolean; busy: boolean; children: ReactNode;
}) {
  const { rowProps, handleProps } = useSortableRow(id);
  return (
    <li {...rowProps} className="flex items-start gap-2 rounded border border-rule bg-surface p-3">
      {canReorder && <DragHandle {...handleProps} disabled={busy} />}
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}
