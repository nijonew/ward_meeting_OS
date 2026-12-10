import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useState } from "react";
import { DragHandle } from "@/components/drag-reorder/DragHandle";
import { DragReorderGroup } from "@/components/drag-reorder/DragReorderGroup";
import { useSortableRow } from "@/lib/hooks/use-sortable-row";
import type { MeetingElement, TemplateElementRow } from "@/lib/data/meeting-elements";
import { meetingKey } from "./meeting.queries";
import { reorderProgram } from "./optimistic-program-order";
import { defaultTemplateKey } from "./templates.queries";
import { changeMeetingTemplate } from "./templates.functions";
import type { TemplateEdit, TemplateScope } from "./template.shared";

type AgendaCache = { status: string; included?: TemplateElementRow[] };

export function TemplateEditor({ scope, queryKey, included, available }: {
  scope: TemplateScope; queryKey: QueryKey; included: TemplateElementRow[]; available: MeetingElement[];
}) {
  const client = useQueryClient();
  // Disables "Save as default template" until something has actually
  // been added, removed, reordered, or slot-counted this session --
  // the user's own request, so clicking it never produces a pointless
  // "Saved" for an agenda that's identical to what's already stored.
  const [hasChanged, setHasChanged] = useState(false);
  const edit = useMutation({
    mutationFn: async (edit: TemplateEdit) => {
      const result = await changeMeetingTemplate({ data: { scope, edit } });
      if (result.error) throw new Error(result.error);
    },
    onSuccess: (_, operation) => setHasChanged(operation.action !== "publish"),
    onMutate: async (operation) => {
      if (operation.action !== "reorder") return;
      await client.cancelQueries({ queryKey, exact: true });
      const previous = client.getQueryData<AgendaCache>(queryKey);
      if (previous?.status !== "ready" || !previous.included) return;
      const updated = client.setQueryData<AgendaCache>(queryKey, {
        ...previous, included: reorderProgram(previous.included, operation.order),
      });
      return { previous, updated };
    },
    onSettled: async (_, error, operation, snapshot) => {
      if (error && snapshot && client.getQueryData(queryKey) === snapshot.updated) {
        client.setQueryData(queryKey, snapshot.previous);
      }
      const keys: QueryKey[] = ["meetingId" in scope ? meetingKey(scope.meetingId) : defaultTemplateKey];
      if (operation.action === "publish") keys.push(defaultTemplateKey);
      await Promise.all(keys.map((key) => client.invalidateQueries({ queryKey: key })));
    },
  });
  const existing = new Set(included.map(({ element_id }) => element_id));
  const choices = available.filter(({ id, key }) => !existing.has(id) || key === "announcements");
  const ids = included.map(({ id }) => id);
  const byId = new Map(included.map((element) => [element.id, element]));

  return (
    <section className="grid gap-3">
      {included.length ? (
        <DragReorderGroup ids={ids} optimistic={false} onReorder={(order) => {
          if (!edit.isPending) edit.mutate({ action: "reorder", expected: ids, order });
        }}>
          {(order) => <ul className="grid gap-2">{order.map((id) => {
            const item = byId.get(id);
            return item && <TemplateRow key={id} item={item} busy={edit.isPending} onEdit={edit.mutate} />;
          })}</ul>}
        </DragReorderGroup>
      ) : <p>No agenda elements.</p>}
      {choices.length > 0 && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
          event.preventDefault();
          const elementId = new FormData(event.currentTarget).get("element");
          if (typeof elementId === "string" && elementId && !edit.isPending) edit.mutate({ action: "add", elementId });
        }}>
          <label className="grid min-w-0 flex-1 gap-1">Agenda element
            <select name="element" required defaultValue="" className="w-full rounded border border-rule bg-surface px-2 py-2">
              <option value="" disabled>Choose an element</option>
              {choices.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <button type="submit" disabled={edit.isPending} className="rounded border border-rule p-2">Add element</button>
        </form>
      )}
      {"meetingId" in scope && (
        <div className="flex flex-col items-start gap-1">
          <button type="button" disabled={edit.isPending || !hasChanged} className="w-fit rounded border border-rule p-2 disabled:opacity-50" onClick={() => {
            if (window.confirm("Replace the default agenda for this meeting type and format? This affects meetings created later.")) {
              edit.mutate({ action: "publish" });
            }
          }}>Save as default template</button>
          {!hasChanged && <p className="text-body text-ink-muted">No changes to save yet.</p>}
        </div>
      )}
      {edit.isError && <p role="alert" className="text-danger">{edit.error.message}</p>}
      {edit.isSuccess && <p role="status">{edit.variables?.action === "publish" ? "Default template saved." : "Agenda saved."}</p>}
    </section>
  );
}

function TemplateRow({ item, busy, onEdit }: { item: TemplateElementRow; busy: boolean; onEdit: (edit: TemplateEdit) => void }) {
  const { rowProps, handleProps } = useSortableRow(item.id);
  return (
    <li {...rowProps} className="flex flex-wrap items-center gap-2 rounded border border-rule bg-surface p-3">
      <DragHandle {...handleProps} disabled={busy} />
      <span className="flex-1">{item.label}</span>
      {item.repeatable && (
        <form key={item.slot_count ?? 1} className="flex items-center gap-2" onSubmit={(event) => {
          event.preventDefault();
          const count = Number(new FormData(event.currentTarget).get("slots"));
          if (!busy) onEdit({ action: "slots", rowId: item.id, count });
        }}>
          <label className="flex items-center gap-1 text-body">Slots
            <input type="number" name="slots" min={1} max={item.max_slots ?? 10} defaultValue={item.slot_count ?? 1}
              required className="w-16 rounded border border-rule bg-surface px-2 py-2" />
          </label>
          <button type="submit" disabled={busy} className="text-body underline">Save slots</button>
        </form>
      )}
      <button type="button" disabled={busy} className="text-body text-danger underline"
        onClick={() => onEdit({ action: "remove", rowId: item.id })}>Remove</button>
    </li>
  );
}
