import { MeetingAnnouncementBlocks } from "@/src/features/meetings/meeting-announcement-blocks";
import { SPECIAL_FORMATS } from "@/lib/data/sacrament-constants";
import { VisitingAuthorities } from "@/src/features/meetings/visiting-authorities";
import { MeetingRabnm } from "@/src/features/rabnm/meeting-rabnm";
import { meetingRabnmQuery } from "@/src/features/rabnm/rabnm.queries";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, redirect, Navigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { DragHandle } from "@/components/drag-reorder/DragHandle";
import { DragReorderGroup } from "@/components/drag-reorder/DragReorderGroup";
import { useSortableRow } from "@/lib/hooks/use-sortable-row";
import { useCombinedSave } from "@/lib/hooks/use-combined-save";
import { StartAgendaFields } from "@/components/planning/StartAgendaFields";
import type { AgendaRow } from "@/lib/data/agenda-rows";
import type { PersonOption } from "@/lib/data/people";
import { agendaFieldGroups, buildAgendaPatch, editableAgendaFields } from "@/lib/data/agenda-form-fields";
import { allProgramItemOptions } from "@/lib/data/sacrament-program-shared";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import { addMeetingProgramItem, removeMeetingProgramItem, reorderMeetingProgram, saveMeetingAgenda, saveMeetingMusic, saveMeetingSpeaker, saveSacramentMeetingFormat, type getMeetingPlanning } from "../features/meetings/planning.functions";
import { CollaborativeMeeting } from "../features/meetings/collaborative-meeting";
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

type Save = (form: FormData) => Promise<{ error?: string; success?: boolean }>;

/**
 * One real <form> per saveable piece of the agenda -- but once a piece
 * is part of the page's combined "Save All Changes" button (`formId`
 * set, `hideActions` true), it renders no border/button/status text of
 * its own: the parent drives it via form.requestSubmit() and reports
 * its own combined status instead. Still a fully real, independent
 * <form onSubmit>/mutation underneath -- requestSubmit() fires this
 * exact same handler, same as a real click on its own (now-hidden)
 * button would.
 */
function PlanningForm({ id, formId, save, children, submitLabel = "Save", onChange, onSaved, hideActions, onStateChange }: {
  id: string; formId?: string; save: Save; children: ReactNode; submitLabel?: string;
  onChange?: () => void; onSaved?: () => void; hideActions?: boolean;
  onStateChange?: (state: { pending: boolean; error: string | null; success: boolean }) => void;
}) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: async (result) => {
      if (!result.success) return;
      await queryClient.invalidateQueries({ queryKey: meetingKey(id) });
      onSaved?.();
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    mutation.mutate(new FormData(event.currentTarget));
  }

  const error = mutation.data?.error ?? (mutation.isError ? "Could not save. Try again." : null);
  useEffect(() => {
    onStateChange?.({ pending: mutation.isPending, error, success: Boolean(mutation.data?.success) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mutation.isPending, error, mutation.data?.success]);

  return (
    <form id={formId} onSubmit={submit} onChange={onChange} className={hideActions ? "contents" : "flex flex-col items-start gap-3"}>
      <input name="meeting_id" type="hidden" value={id} />
      <fieldset disabled={mutation.isPending} className="contents">{children}</fieldset>
      {!hideActions && (
        <>
          <button type="submit" disabled={mutation.isPending} className="rounded bg-accent px-3 py-1 text-paper">
            {mutation.isPending ? "Saving…" : submitLabel}
          </button>
          {error && <p role="alert">{error}</p>}
          {mutation.data?.success && <p role="status">Saved</p>}
        </>
      )}
    </form>
  );
}

function AgendaPlanningForm({ id, formId, rows, people, hideActions, onStateChange }: {
  id: string; formId?: string; rows: AgendaRow[]; people: PersonOption[]; hideActions?: boolean;
  onStateChange?: (state: { pending: boolean; error: string | null; success: boolean }) => void;
}) {
  const [draft, setDraft] = useState<AgendaRow[] | null>(null);
  const displayed = draft ?? rows;
  const groups = displayed.flatMap(agendaFieldGroups);
  return (
    <PlanningForm
      id={id}
      formId={formId}
      hideActions={hideActions}
      onStateChange={onStateChange}
      onChange={() => setDraft((previous) => previous ?? rows)}
      onSaved={() => setDraft(null)}
      save={(form) => saveMeetingAgenda({ data: buildAgendaPatch(form, groups) })}
    >
      <StartAgendaFields key={JSON.stringify(groups)} rows={displayed} people={people} />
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

/** A plain mutation + button, deliberately not a <form> -- it sits
 *  right next to the item's own combined-save <form id="program-...">,
 *  and HTML forbids nesting forms. Removal commits immediately, same
 *  as every other add/remove control on this page; it's not part of
 *  "Save All Changes". */
function RemoveProgramItemButton({ meetingId, itemId }: { meetingId: string; itemId: string }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      form.set("meeting_id", meetingId);
      form.set("item_id", itemId);
      return removeMeetingProgramItem({ data: form });
    },
    onSuccess: async (result) => {
      if (result.success) await queryClient.invalidateQueries({ queryKey: meetingKey(meetingId) });
    },
  });
  return (
    <div className="flex flex-col items-start gap-1">
      <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending}
        className="text-sm text-danger underline">
        {mutation.isPending ? "Removing…" : "Remove"}
      </button>
      {(mutation.data?.error || mutation.isError) && <p role="alert" className="text-sm">{mutation.data?.error ?? "Could not remove. Try again."}</p>}
    </div>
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
    <div {...rowProps} className="grid grid-cols-[auto_1fr_auto] items-start gap-3 border-t border-rule pt-3">
      <DragHandle {...handleProps} disabled={busy} />
      <div className="min-w-0">{children}</div>
      <RemoveProgramItemButton meetingId={meetingId} itemId={itemId} />
    </div>
  );
}

function PlanningPage() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(planningQuery(id));
  if (data.status === "signed-out") return <Navigate to="/login" search={{ error: undefined }} />;
  if (data.status === "public") return <Navigate to="/meetings/$id/public" params={{ id }} />;
  if (data.status === "conducting") return <Navigate to="/meetings/$id/conducting" params={{ id }} />;
  if (data.status === "collaborative") return <CollaborativeMeeting id={id} planning />;
  if (data.status === "read-only" || (data.status === "archived" && !data.isSacrament)) {
    return <Navigate to="/meetings/$id/archived" params={{ id }} />;
  }
  if (data.status === "archived") return (
    <section className="flex flex-col gap-3">
      <h1 className="font-display text-display-l">Archived meeting</h1>
      {data.isSacrament && <Link to="/meetings/$id/public" params={{ id }} className="underline">Public program</Link>}
    </section>
  );
  if (data.status !== "ready") return null;

  return <ReadyPlanningPage id={id} data={data} />;
}

function CombinedSaveBar({ save }: { save: ReturnType<typeof useCombinedSave> }) {
  return (
    <div className="flex items-center gap-3 border-y border-rule py-3">
      <button type="button" onClick={save.submit} disabled={save.isPending}
        className="rounded bg-accent px-4 py-2 font-medium text-paper">
        {save.isPending ? "Saving…" : "Save All Changes"}
      </button>
      {save.error && <p role="alert" className="text-sm text-danger">{save.error}</p>}
      {save.isSuccess && <p role="status" className="text-sm">Saved</p>}
    </div>
  );
}

type PlanningData = Awaited<ReturnType<typeof getMeetingPlanning>>;
type ReadyPlanningData = Extract<PlanningData, { status: "ready" }>;

function ReadyPlanningPage({ id, data }: { id: string; data: ReadyPlanningData }) {
  const editableProgramItems = data.program.filter(
    (item) => item.kind === "speaker" || item.kind === "youth_speaker" || item.kind === "musical_number" || item.kind === "intermediate_hymn"
  );
  const hasOpeningAgenda = data.agenda.opening.some((row) => editableAgendaFields(row).length > 0);
  const hasClosingAgenda = data.agenda.closing.some((row) => editableAgendaFields(row).length > 0);

  const formIds = [
    "format",
    ...(hasOpeningAgenda ? ["agenda-opening"] : []),
    ...editableProgramItems.map((item) => `program-${item.id}`),
    ...(hasClosingAgenda ? ["agenda-closing"] : []),
  ];
  const save = useCombinedSave(formIds);

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-display-l">{data.meeting.title}</h1>
        <p className="text-sm text-ink-muted">{formatAnnouncementDate(data.meeting.date)}{data.meeting.cancelled && " · Cancelled"}</p>
      </div>

      <CombinedSaveBar save={save} />

      <PlanningForm key={data.specialFormat} id={id} formId="format" hideActions
        onStateChange={(s) => save.report("format", s)}
        save={(form) => saveSacramentMeetingFormat({ data: form })}>
        <label className="grid gap-1 text-sm">Meeting format
          <select name="special_format" defaultValue={data.specialFormat} className="rounded border border-rule bg-paper p-2">
            {SPECIAL_FORMATS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <p className="text-sm text-ink-muted">Adds missing agenda and program items for this format. Existing assignments stay in place.</p>
      </PlanningForm>
      <Link to="/meetings/$id/template" params={{ id }} className="w-fit text-sm underline">Edit agenda elements</Link>

      {hasOpeningAgenda && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl">Agenda</h2>
          <AgendaPlanningForm id={id} formId="agenda-opening" hideActions
            onStateChange={(s) => save.report("agenda-opening", s)}
            rows={data.agenda.opening} people={data.people} />
        </section>
      )}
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
            const formId = `program-${item.id}`;
            const onStateChange = (s: { pending: boolean; error: string | null; success: boolean }) => save.report(formId, s);
            return item.kind === "speaker" || item.kind === "youth_speaker" ? (
          <PlanningForm key={item.id} id={id} formId={formId} hideActions onStateChange={onStateChange}
            save={(form) => saveMeetingSpeaker({ data: form })}>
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
          <PlanningForm key={item.id} id={id} formId={formId} hideActions onStateChange={onStateChange}
            save={(form) => saveMeetingMusic({ data: form })}>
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
      {hasClosingAgenda && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl">Closing agenda</h2>
          <AgendaPlanningForm id={id} formId="agenda-closing" hideActions
            onStateChange={(s) => save.report("agenda-closing", s)}
            rows={data.agenda.closing} people={data.people} />
        </section>
      )}

      <CombinedSaveBar save={save} />
    </section>
  );
}
