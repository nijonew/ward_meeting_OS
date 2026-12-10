import { HeaderActions } from "@/src/components/HeaderActions";
import { MeetingAnnouncementBlocks } from "@/src/features/meetings/meeting-announcement-blocks";
import { VisitingAuthorities } from "@/src/features/meetings/visiting-authorities";
import { MeetingRabnm } from "@/src/features/rabnm/meeting-rabnm";
import { meetingRabnmQuery } from "@/src/features/rabnm/rabnm.queries";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, redirect, Navigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { DragHandle } from "@/components/drag-reorder/DragHandle";
import { DragReorderGroup } from "@/components/drag-reorder/DragReorderGroup";
import { useSortableRow } from "@/lib/hooks/use-sortable-row";
import { useCombinedSave } from "@/lib/hooks/use-combined-save";
import { StartAgendaFields } from "@/components/planning/StartAgendaFields";
import { PersonOrGuestField } from "@/components/planning/PersonOrGuestField";
import type { AgendaRow, AgendaSegment } from "@/lib/data/agenda-rows";
import type { PersonOption } from "@/lib/data/people";
import { agendaFieldGroups, buildAgendaPatch, editableAgendaFields } from "@/lib/data/agenda-form-fields";
import { allProgramItemOptions } from "@/lib/data/sacrament-program-shared";
import { formatAnnouncementDate } from "@/lib/data/announcement-schedule";
import { addMeetingProgramItem, removeMeetingProgramItem, reorderMeetingProgram, saveMeetingAgenda, saveMeetingMusic, saveMeetingSpeaker, saveSacramentMeetingFormat, type getMeetingPlanning } from "../features/meetings/planning.functions";
import { CollaborativeMeeting } from "../features/meetings/collaborative-meeting";
import { collaborativeQuery, meetingKey, planningQuery } from "../features/meetings/meeting.queries";
import { reorderProgram } from "../features/meetings/optimistic-program-order";
import { PlanningForm } from "../features/meetings/planning-form";
import { TemplatePane } from "../features/meetings/template-pane";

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

/** Every grid segment's own formId, but only when it actually has a
 *  field to save -- same "don't register an empty form" rule the old
 *  single opening/closing forms already followed, just checked per
 *  chunk now that a half can hold more than one. */
function gridFormIds(segments: AgendaSegment[]): string[] {
  const ids: string[] = [];
  for (const segment of segments) {
    if (segment.type === "grid" && segment.rows.some((row) => editableAgendaFields(row).length > 0)) ids.push(segment.id);
  }
  return ids;
}

/**
 * Renders one half's own segments (see segmentAgendaRows, lib/data/
 * agenda-rows.ts) in the exact order they're actually in -- a grid
 * chunk for a run of ordinary fields, or Visiting Authorities/Ward
 * Business/an Announcements block right where that element really
 * falls, rather than always after the whole grid regardless of its
 * own position (2026-12-10 fix). `heading` shows once, above the
 * first grid chunk this half actually has something to save in --
 * every special section still carries its own heading, same as
 * before.
 */
function AgendaSegments({ id, segments, heading, data, save }: {
  id: string;
  segments: AgendaSegment[];
  heading: string;
  data: ReadyPlanningData;
  save: ReturnType<typeof useCombinedSave>;
}) {
  let shownHeading = false;
  return <>{segments.map((segment) => {
    if (segment.type === "visiting_authorities") {
      return data.agenda.visitors && <VisitingAuthorities key="visiting_authorities" meetingId={id} {...data.agenda.visitors} />;
    }
    if (segment.type === "ward_business") {
      return data.canManageRabnm && <MeetingRabnm key="ward_business" id={id} />;
    }
    if (segment.type === "announcements") {
      return (
        <MeetingAnnouncementBlocks key={segment.row.id} id={id} rows={[segment.row]}
          blockIds={data.agenda.blockIds} pullable={data.agenda.pullableAnnouncements} />
      );
    }
    if (!segment.rows.some((row) => editableAgendaFields(row).length > 0)) return null;
    const node = (
      <section key={segment.id} className="flex flex-col gap-3">
        {!shownHeading && <h2 className="font-display text-display-m">{heading}</h2>}
        <AgendaPlanningForm id={id} formId={segment.id} hideActions
          onStateChange={(s) => save.report(segment.id, s)}
          rows={segment.rows} people={data.people} />
      </section>
    );
    shownHeading = true;
    return node;
  })}</>;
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
        className="text-body text-danger underline">
        {mutation.isPending ? "Removing…" : "Remove"}
      </button>
      {(mutation.data?.error || mutation.isError) && <p role="alert" className="text-body">{mutation.data?.error ?? "Could not remove. Try again."}</p>}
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

/**
 * The agenda's save, in the sticky header.
 *
 * Render this exactly ONCE per page. It used to be an in-page bar shown
 * both above and below the agenda, so you could save from either end of
 * a long page -- harmless when it sat in the flow, but once it paints
 * into the header both copies landed there and the header showed two
 * identical "Save All Changes" buttons (reported 2026-12-10). The header
 * already solves what the second copy was for.
 *
 * Safe to portal even though this drives real <form>s: useCombinedSave
 * calls requestSubmit() on them by id, so the button never relied on
 * being inside one. The status rides along rather than staying in the
 * page, since a result shown where the button no longer is would sit
 * below the fold on a scrolled page -- `error` here is one short string
 * (the first failing form's message), so it fits.
 */
function CombinedSaveAction({ save }: { save: ReturnType<typeof useCombinedSave> }) {
  return (
    <HeaderActions>
      <button type="button" onClick={save.submit} disabled={save.isPending}
        className="rounded bg-accent px-4 py-2 font-medium text-paper">
        {save.isPending ? "Saving…" : "Save All Changes"}
      </button>
      {save.error && <p role="alert" className="text-caption text-danger">{save.error}</p>}
      {save.isSuccess && !save.error && <p role="status" className="text-caption text-success">Saved</p>}
    </HeaderActions>
  );
}

type PlanningData = Awaited<ReturnType<typeof getMeetingPlanning>>;
type ReadyPlanningData = Extract<PlanningData, { status: "ready" }>;

function ReadyPlanningPage({ id, data }: { id: string; data: ReadyPlanningData }) {
  const editableProgramItems = data.program.filter(
    (item) => item.kind === "speaker" || item.kind === "youth_speaker" || item.kind === "musical_number" || item.kind === "intermediate_hymn"
  );
  const formIds = [
    "format",
    ...gridFormIds(data.agenda.openingSegments),
    ...editableProgramItems.map((item) => `program-${item.id}`),
    ...gridFormIds(data.agenda.closingSegments),
  ];
  const save = useCombinedSave(formIds);

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-display-l">{data.meeting.title}</h1>
        <p className="text-body text-ink-muted">{formatAnnouncementDate(data.meeting.date)}{data.meeting.cancelled && " · Cancelled"}</p>
      </div>

      <CombinedSaveAction save={save} />

      <TemplatePane id={id} format={{
        formId: "format",
        current: data.specialFormat,
        onStateChange: (s) => save.report("format", s),
        save: (form) => saveSacramentMeetingFormat({ data: form }),
      }} />

      <AgendaSegments id={id} segments={data.agenda.openingSegments} heading="Agenda" data={data} save={save} />
      {!data.agenda.hasWardBusinessElement && data.canManageRabnm && <MeetingRabnm id={id} />}

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-display-m">Teaching program</h2>
        <PlanningForm id={id} save={(form) => addMeetingProgramItem({ data: form })} submitLabel="Add item">
          <label className="flex w-full flex-col gap-1 text-body">
            Program item
            <select name="item_key" required className="rounded border border-rule bg-surface px-2 py-2">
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
            {/* inline: this row already has a drag handle to its left and a
                Remove to its right, so stacking the label above the field left
                the title alone on the handle's row and the field below it. */}
            <PersonOrGuestField inline label={item.label} personField="person_id" guestField="guest_name"
              personValue={item.personId} guestValue={item.guestName} people={data.people} />
          </PlanningForm>
        ) : item.kind === "musical_number" || item.kind === "intermediate_hymn" ? (
          <PlanningForm key={item.id} id={id} formId={formId} hideActions onStateChange={onStateChange}
            save={(form) => saveMeetingMusic({ data: form })}>
            <input type="hidden" name="slot" value={item.itemKey} />
            <h3 className="font-display text-display-s">{item.label}</h3>
            {/* Number and title share a row, the number narrow -- same
                pairing as the Opening/Sacrament/Closing hymn rows. A
                musical number has no number field, so its title simply
                takes the whole row. */}
            <div className="flex flex-wrap items-end gap-2">
            {item.kind === "intermediate_hymn" && (
              <label className="flex w-24 shrink-0 flex-col gap-1 text-body">
                Hymn number
                <input name="hymn_number" defaultValue={item.hymnNumber} maxLength={32} className="w-full rounded border border-rule bg-surface px-2 py-2" />
              </label>
            )}
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-body">
              Title
              <input name="piece_name" defaultValue={item.title} maxLength={200} className="w-full rounded border border-rule bg-surface px-2 py-2" />
            </label>
            </div>
            {item.kind === "musical_number" && (
              <>
                <label className="flex w-full flex-col gap-1 text-body">
                  Performer
                  <input name="performer" defaultValue={item.performer} maxLength={200} className="rounded border border-rule bg-surface px-2 py-2" />
                </label>
                {/* accompanist_id is a plain FK with no guest column, so this
                    scrolls and filters but takes no write-in. */}
                <PersonOrGuestField label="Accompanist" personField="accompanist_id"
                  personValue={item.accompanistId} people={data.people} />
              </>
            )}
          </PlanningForm>
        ) : <p>{item.label}</p>;
          }}
        </ProgramOrder>
      </section>
      <AgendaSegments id={id} segments={data.agenda.closingSegments} heading="Closing agenda" data={data} save={save} />
    </section>
  );
}
