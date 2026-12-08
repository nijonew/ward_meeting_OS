import { MeetingAnnouncementBlocks } from "@/src/features/meetings/meeting-announcement-blocks";
import { SPECIAL_FORMATS } from "@/lib/data/sacrament-constants";
import { VisitingAuthorities } from "@/src/features/meetings/visiting-authorities";
import { MeetingRabnm } from "@/src/features/rabnm/meeting-rabnm";
import { meetingRabnmQuery } from "@/src/features/rabnm/rabnm.queries";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, redirect, Navigate } from "@tanstack/react-router";
import { useState, type FormEvent, type ReactNode } from "react";
import { DragHandle } from "@/components/drag-reorder/DragHandle";
import { DragReorderGroup } from "@/components/drag-reorder/DragReorderGroup";
import { useSortableRow } from "@/lib/hooks/use-sortable-row";
import { StartAgendaFields } from "@/components/planning/StartAgendaFields";
import type { AgendaRow } from "@/lib/data/agenda-rows";
import type { PersonOption } from "@/lib/data/people";
import { agendaFieldGroups, buildAgendaPatch, editableAgendaFields } from "@/lib/data/agenda-form-fields";
import { allProgramItemOptions } from "@/lib/data/sacrament-program-shared";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import { addMeetingProgramItem, removeMeetingProgramItem, reorderMeetingProgram, saveMeetingAgenda, saveMeetingMusic, saveMeetingPublication, saveMeetingSpeaker, saveSacramentMeetingFormat } from "../features/meetings/planning.functions";
import { CollaborativeMeeting } from "../features/meetings/collaborative-meeting";
import { invalidateSacramentPlanning } from "../features/meetings/meeting-cache";
import { collaborativeQuery, meetingKey, planningQuery } from "../features/meetings/meeting.queries";
import { reorderProgram } from "../features/meetings/optimistic-program-order";

export const Route = createFileRoute("/meetings/$id/planning")({
  loader: async ({ location, params, context }) => {
    const result = await context.queryClient.fetchQuery(planningQuery(params.id));
    if (result.status === "signed-out") throw redirect({ to: "/login", search: { next: location.href } });
    if (result.status === "missing") throw notFound();
    if (result.status === "public") throw redirect({ to: "/meetings/$id/public", params });
    if (result.status === "conducting") throw redirect({ to: "/meetings/$id/conducting", params });
    if (result.status === "read-only" || (result.status === "archived" && !result.isSacrament)) {
      throw redirect({ to: "/meetings/$id/archived", params });
    }
    if (result.status === "ready" && result.canManageRabnm) await context.queryClient.fetchQuery(meetingRabnmQuery(params.id));
    if (result.status === "collaborative") await context.queryClient.fetchQuery(collaborativeQuery(params.id));
  },
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "Meeting planning" }] }),
  component: PlanningPage,
});

const speakerTables = ["sacrament_speakers_adults", "sacrament_speakers_youth"];
const agendaTables = ["sacrament_assignments", "meeting_element_notes", "sacrament_planning", "sacrament_music", ...speakerTables];

type Save = (form: FormData) => Promise<{ error?: string; success?: boolean; conflict?: boolean }>;

function PlanningForm({ id, save, children, submitLabel = "Save", tables, onChange, onSaved, onReload }: {
  id: string; save: Save; children: ReactNode; submitLabel?: string; tables?: readonly string[]; onChange?: () => void; onSaved?: () => void; onReload?: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: save,
    onSettled: async (result) => {
      // A multi-field save or a lost response can leave committed changes even when the save reports an error.
      await invalidateSacramentPlanning(queryClient, id, tables);
      if (result?.success) onSaved?.();
    },
  });
  const reload = useMutation({
    mutationFn: async () => { await onReload?.(); },
    onSuccess: () => mutation.reset(),
  });
  const busy = mutation.isPending || reload.isPending;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    reload.reset();
    mutation.mutate(new FormData(event.currentTarget));
  }

  return (
    <form onSubmit={submit} onChange={onChange} className="flex flex-col items-start gap-3 rounded border border-rule bg-surface p-4">
      <input name="meeting_id" type="hidden" value={id} />
      <fieldset disabled={busy} className="contents">{children}</fieldset>
      <button type="submit" disabled={busy} className="rounded bg-accent px-3 py-1 text-paper">
        {mutation.isPending ? "Saving…" : submitLabel}
      </button>
      {(mutation.data?.error || mutation.isError) && <p role="alert">{mutation.data?.error ?? "Could not save. Try again."}</p>}
      {mutation.data?.conflict && onReload && (
        <button type="button" disabled={busy} className="underline" onClick={() => reload.mutate()}>
          {reload.isPending ? "Reloading…" : "Discard draft and reload"}
        </button>
      )}
      {reload.isError && mutation.data?.conflict && <p role="alert">Could not reload the agenda. Your draft is still here.</p>}
      {mutation.data?.success && <p role="status">Saved</p>}
    </form>
  );
}

function AgendaPlanningForm({ id, rows, people }: { id: string; rows: AgendaRow[]; people: PersonOption[] }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<AgendaRow[] | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const displayed = draft ?? rows;
  const groups = displayed.flatMap(agendaFieldGroups);
  return (
    <PlanningForm
      id={id}
      tables={agendaTables}
      onChange={() => setDraft((previous) => previous ?? rows)}
      onSaved={() => setDraft(null)}
      onReload={async () => {
        await queryClient.refetchQueries({ queryKey: planningQuery(id).queryKey, exact: true }, { throwOnError: true });
        setDraft(null);
        setReloadCount((count) => count + 1);
      }}
      save={(form) => saveMeetingAgenda({ data: buildAgendaPatch(form, groups) })}
    >
      <StartAgendaFields key={JSON.stringify([reloadCount, groups])} rows={displayed} people={people} />
    </PlanningForm>
  );
}

function ProgramOrder({ id, itemIds, children }: {
  id: string;
  itemIds: string[];
  children: (itemId: string) => ReactNode;
}) {
  const queryClient = useQueryClient();
  const { queryKey } = planningQuery(id);
  const reorder = useMutation({
    mutationFn: (data: { id: string; expectedOrder: string[]; newOrder: string[] }) => reorderMeetingProgram({ data }),
    onMutate: async ({ newOrder }) => {
      await queryClient.cancelQueries({ queryKey, exact: true });
      const previous = queryClient.getQueryData(queryKey);
      if (previous?.status !== "ready") return;
      const updated = queryClient.setQueryData<typeof previous>(queryKey, {
        ...previous,
        program: reorderProgram(previous.program, newOrder),
      });
      return { previous, updated };
    },
    onSettled: async (result, error, _variables, snapshot) => {
      // Skip rollback if a session change or a newer response replaced this snapshot.
      if ((error || result?.error) && snapshot && queryClient.getQueryData(queryKey) === snapshot.updated) {
        queryClient.setQueryData(queryKey, snapshot.previous);
      }
      await queryClient.invalidateQueries({ queryKey: meetingKey(id) });
    },
  });

  return (
    <>
      {(reorder.data?.error || reorder.isError) && <p role="alert">{reorder.data?.error ?? "Could not reorder the program."}</p>}
      <DragReorderGroup
        ids={itemIds}
        optimistic={false}
        onReorder={(newOrder) => {
          if (!reorder.isPending) reorder.mutate({ id, expectedOrder: itemIds, newOrder });
        }}
      >
        {(order) => order.map((itemId) => (
          <ProgramEntry key={itemId} itemId={itemId} meetingId={id} busy={reorder.isPending}>
            {children(itemId)}
          </ProgramEntry>
        ))}
      </DragReorderGroup>
    </>
  );
}

function ProgramEntry({ itemId, meetingId, busy, children }: {
  itemId: string;
  meetingId: string;
  busy: boolean;
  children: ReactNode;
}) {
  const { rowProps, handleProps } = useSortableRow(itemId);
  return (
    <div {...rowProps} className="grid grid-cols-[auto_1fr] items-start gap-2">
      <DragHandle {...handleProps} disabled={busy} />
      <div className="min-w-0 space-y-2">
        {children}
        <PlanningForm id={meetingId} tables={[...speakerTables, "sacrament_music"]} save={(form) => removeMeetingProgramItem({ data: form })} submitLabel="Remove item">
          <input type="hidden" name="item_id" value={itemId} />
        </PlanningForm>
      </div>
    </div>
  );
}

function PlanningPage() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(planningQuery(id));
  if (data.status === "signed-out") return <Navigate to="/login" search={{ error: undefined }} />;
  if (data.status === "public") return <Navigate to="/meetings/$id/public" params={{ id }} />;
  if (data.status === "conducting") return <Navigate to="/meetings/$id/conducting" params={{ id }} />;
  if (data.status === "collaborative") return <CollaborativeMeeting key={id} id={id} planning />;
  if (data.status === "read-only" || (data.status === "archived" && !data.isSacrament)) {
    return <Navigate to="/meetings/$id/archived" params={{ id }} />;
  }
  if (data.status === "archived") return (
    <section className="flex flex-col gap-3">
      <h1 className="font-display text-3xl">Archived meeting</h1>
      {data.isSacrament && <Link to="/meetings/$id/public" params={{ id }} className="underline">Public program</Link>}
    </section>
  );
  if (data.status !== "ready") return null;

  return (
    <section key={id} className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-3xl">{data.meeting.title}</h1>
        <p className="text-sm text-ink-muted">{formatAnnouncementDate(data.meeting.date)}{data.meeting.cancelled && " · Cancelled"}</p>
      </div>
      <nav className="flex gap-4 text-sm underline" aria-label="Meeting views">
        {data.canConduct && <Link to="/meetings/$id/conducting" params={{ id }}>Conducting</Link>}
        <Link to="/meetings/$id/public" params={{ id }}>Public program</Link>
      </nav>
      <PlanningForm key={data.specialFormat} id={id} tables={["sacrament_planning"]} save={(form) => saveSacramentMeetingFormat({ data: form })} submitLabel="Apply format">
        <label className="grid gap-1 text-sm">Meeting format
          <select name="special_format" defaultValue={data.specialFormat} className="rounded border border-rule bg-paper p-2">
            {SPECIAL_FORMATS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <p className="text-sm text-ink-muted">Adds missing agenda and program items for this format. Existing assignments stay in place.</p>
      </PlanningForm>
      {data.agenda.opening.some((row) => editableAgendaFields(row).length > 0) && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl">Agenda</h2>
          <AgendaPlanningForm id={id} rows={data.agenda.opening} people={data.people} />
        </section>
      )}
      <PlanningForm id={id} tables={["sacrament_planning"]} save={(form) => saveMeetingPublication({ data: form })}>
        <label className="flex items-center gap-2">
          <input key={String(data.readyForPublic)} type="checkbox" name="ready_for_public" defaultChecked={data.readyForPublic} />
          Ready for public viewing
        </label>
      </PlanningForm>
      <Link to="/meetings/$id/template" params={{ id }} className="w-fit underline">Edit agenda elements</Link>
      {data.agenda.visitors && <VisitingAuthorities meetingId={id} {...data.agenda.visitors} />}
      {data.canManageRabnm && <MeetingRabnm id={id} />}
      <MeetingAnnouncementBlocks id={id} rows={data.agenda.opening} blockIds={data.agenda.blockIds} pullable={data.agenda.pullableAnnouncements} />
      <section className="flex flex-col gap-3">
        <h2 className="font-display text-xl">Teaching program</h2>
        <PlanningForm id={id} save={(form) => addMeetingProgramItem({ data: form })} submitLabel="Add item">
          <label className="flex w-full flex-col gap-1">
            Program item
            <select name="item_key" required className="rounded border border-rule px-2 py-1">
              <option value="">Choose an item</option>
              {allProgramItemOptions()
                .filter(({ key }) => key === "intermediate_hymn" || !data.program.some((item) => item.itemKey === key))
                .map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        </PlanningForm>
        {data.program.length === 0 && <p>No teaching items are scheduled.</p>}
        <ProgramOrder id={id} itemIds={data.program.map((item) => item.id)}>
          {(itemId) => {
            const item = data.program.find(({ id }) => id === itemId);
            if (!item) return null;
            return item.kind === "speaker" || item.kind === "youth_speaker" ? (
          <PlanningForm key={item.id} id={id} tables={[item.kind === "youth_speaker" ? speakerTables[1] : speakerTables[0]]} save={(form) => saveMeetingSpeaker({ data: form })}>
            <input type="hidden" name="slot" value={item.itemKey} />
            <label className="flex w-full flex-col gap-1">
              {item.label}
              <select name="person_id" defaultValue={item.personId} className="rounded border border-rule px-2 py-1">
                <option value="">Choose a person or enter a guest</option>
                {data.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                {item.personId && !data.people.some((person) => person.id === item.personId) &&
                  <option value={item.personId}>Current assignment</option>}
              </select>
            </label>
            <label className="flex w-full flex-col gap-1">
              Guest name
              <input name="guest_name" defaultValue={item.guestName} maxLength={200} className="rounded border border-rule px-2 py-1" />
            </label>
          </PlanningForm>
        ) : item.kind === "musical_number" || item.kind === "intermediate_hymn" ? (
          <PlanningForm key={item.id} id={id} tables={["sacrament_music"]} save={(form) => saveMeetingMusic({ data: form })}>
            <input type="hidden" name="slot" value={item.itemKey} />
            <h3 className="font-semibold">{item.label}</h3>
            {item.kind === "intermediate_hymn" && (
              <label className="flex w-full flex-col gap-1">
                Hymn number
                <input name="hymn_number" defaultValue={item.hymnNumber} maxLength={32} className="rounded border border-rule px-2 py-1" />
              </label>
            )}
            <label className="flex w-full flex-col gap-1">
              Title
              <input name="piece_name" defaultValue={item.title} maxLength={200} className="rounded border border-rule px-2 py-1" />
            </label>
            {item.kind === "musical_number" && (
              <>
                <label className="flex w-full flex-col gap-1">
                  Performer
                  <input name="performer" defaultValue={item.performer} maxLength={200} className="rounded border border-rule px-2 py-1" />
                </label>
                <label className="flex w-full flex-col gap-1">
                  Accompanist
                  <select name="accompanist_id" defaultValue={item.accompanistId} className="rounded border border-rule px-2 py-1">
                    <option value="">Choose a person</option>
                    {data.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                    {item.accompanistId && !data.people.some((person) => person.id === item.accompanistId) &&
                      <option value={item.accompanistId}>Current assignment</option>}
                  </select>
                </label>
              </>
            )}
          </PlanningForm>
        ) : <p>{item.label}</p>;
          }}
        </ProgramOrder>
      </section>
      <MeetingAnnouncementBlocks id={id} rows={data.agenda.closing} blockIds={data.agenda.blockIds} pullable={data.agenda.pullableAnnouncements} />
      {data.agenda.closing.some((row) => editableAgendaFields(row).length > 0) && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl">Closing agenda</h2>
          <AgendaPlanningForm id={id} rows={data.agenda.closing} people={data.people} />
        </section>
      )}
    </section>
  );
}
