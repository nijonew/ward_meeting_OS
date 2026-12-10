import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DragHandle } from "@/components/drag-reorder/DragHandle";
import { DragReorderGroup } from "@/components/drag-reorder/DragReorderGroup";
import { useSortableRow } from "@/lib/hooks/use-sortable-row";
import type { AgendaRow, AgendaSegment } from "@/lib/data/agenda-rows";
import type { PulledAnnouncement } from "@/lib/data/sacrament-announcements";
import { meetingKey, planningQuery } from "./meeting.queries";
import { changeMeetingAnnouncement } from "./meeting-announcements.functions";
import { reorderProgram } from "./optimistic-program-order";

export function MeetingAnnouncementBlocks({ id, rows, blockIds, pullable }: {
  id: string; rows: AgendaRow[]; blockIds: string[]; pullable: Pick<PulledAnnouncement, "id" | "title">[];
}) {
  return rows.flatMap((row) => row.kind === "announcements" ? [
    <AnnouncementBlock key={row.id} meetingId={id} row={row} available={pullable} editable={blockIds.includes(row.id)} />,
  ] : []);
}

function AnnouncementBlock({ meetingId, row, available, editable }: {
  meetingId: string; row: Extract<AgendaRow, { kind: "announcements" }>; available: Pick<PulledAnnouncement, "id" | "title">[]; editable: boolean;
}) {
  const client = useQueryClient();
  const query = planningQuery(meetingId);
  const change = useMutation({
    mutationFn: async (edit: Parameters<typeof changeMeetingAnnouncement>[0]["data"]["edit"]) => {
      const result = await changeMeetingAnnouncement({ data: { meetingId, blockId: row.id, edit } });
      if (result.error) throw new Error(result.error);
    },
    onMutate: async (edit) => {
      if (edit.action !== "reorder") return;
      await client.cancelQueries({ queryKey: query.queryKey, exact: true });
      const previous = client.getQueryData(query.queryKey);
      if (previous?.status !== "ready") return;
      const update = (segment: AgendaSegment) => segment.type === "announcements" && segment.row.id === row.id
        ? { ...segment, row: { ...segment.row, items: reorderProgram(segment.row.items, edit.order) } } : segment;
      const updated = client.setQueryData<typeof previous>(query.queryKey, {
        ...previous,
        agenda: {
          ...previous.agenda,
          openingSegments: previous.agenda.openingSegments.map(update),
          closingSegments: previous.agenda.closingSegments.map(update),
        },
      });
      return { previous, updated };
    },
    onSettled: async (_, error, _edit, snapshot) => {
      if (error && snapshot && client.getQueryData(query.queryKey) === snapshot.updated) {
        client.setQueryData(query.queryKey, snapshot.previous);
      }
      await client.invalidateQueries({ queryKey: meetingKey(meetingId) });
    },
  });
  const items = new Map(row.items.map((item) => [item.id, item]));
  const ids = row.items.map(({ id }) => id);
  return (
    <section className="grid gap-3">
      <h2 className="font-display text-display-m">{row.label}</h2>
      {ids.length ? (
        <DragReorderGroup ids={ids} optimistic={false} onReorder={(order) => {
          if (editable && !change.isPending) change.mutate({ action: "reorder", expected: ids, order });
        }}>
          {(order) => <ul className="grid gap-2">{order.map((id) => {
            const item = items.get(id);
            return item && (
              <AnnouncementRow key={id} item={item} editable={editable} busy={change.isPending}
                remove={() => change.mutate({ action: "remove", announcementId: id })} />
            );
          })}</ul>}
        </DragReorderGroup>
      ) : <p>No announcements in this block.</p>}
      {!editable && <p>Add an announcements block in the agenda editor to manage its announcements.</p>}
      {editable && available.length > 0 && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
          event.preventDefault();
          const announcementId = new FormData(event.currentTarget).get("announcement");
          if (typeof announcementId === "string" && announcementId && !change.isPending) {
            const form = event.currentTarget;
            change.mutate({ action: "add", announcementId }, { onSuccess: () => form.reset() });
          }
        }}>
          <label className="grid min-w-0 flex-1 gap-1 text-body">Announcement
            <select name="announcement" defaultValue="" required className="w-full rounded border border-rule bg-surface px-2 py-2">
              <option value="" disabled>Choose an announcement</option>
              {available.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
            </select>
          </label>
          <button type="submit" disabled={change.isPending} className="rounded border border-rule p-2">Add to block</button>
        </form>
      )}
      {change.isError && <p role="alert" className="text-danger">{change.error.message}</p>}
    </section>
  );
}

function AnnouncementRow({ item, editable, busy, remove }: {
  item: PulledAnnouncement; editable: boolean; busy: boolean; remove: () => void;
}) {
  const { rowProps, handleProps } = useSortableRow(item.id);
  return (
    <li {...rowProps} className="flex items-center gap-2 border-t border-rule pt-2">
      {editable && <DragHandle {...handleProps} disabled={busy} />}
      <h3 className="flex-1 font-medium">{item.title}</h3>
      {editable && <button type="button" onClick={remove} disabled={busy} className="text-body text-danger underline">Remove</button>}
    </li>
  );
}
