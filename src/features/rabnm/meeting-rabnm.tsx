import { DragHandle } from "@/components/drag-reorder/DragHandle";
import { DragReorderGroup } from "@/components/drag-reorder/DragReorderGroup";
import { isWardBusinessSectionOrder } from "@/lib/data/ward-settings";
import { useSortableRow } from "@/lib/hooks/use-sortable-row";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { RABNM_PLANNING_TYPES } from "@/lib/data/sacrament-constants";
import type { RabnmPlanningRow } from "@/lib/data/sacrament-rabnm-planning-read";
import { refreshCallingPlanning } from "@/src/features/callings/planning.queries";
import { changeRabnmQueue, editMeetingCalling, editWardBusinessSectionOrder } from "./rabnm.functions";
import { meetingRabnmQuery, refreshRabnm } from "./rabnm.queries";

function itemLabel(item: RabnmPlanningRow) {
  return [item.baby_name, item.people.map(({ name }) => name).join(", "), item.detail].filter(Boolean).join(" · ")
    || RABNM_PLANNING_TYPES.find(({ value }) => value === item.type)?.label;
}

export function MeetingRabnm({ id }: { id: string }) {
  const { data } = useSuspenseQuery(meetingRabnmQuery(id));
  const client = useQueryClient();
  const move = useMutation({
    mutationFn: (input: { action: "place" | "return"; planId: string }) => {
      const form = new FormData();
      form.set("action", input.action);
      form.set("plan_id", input.planId);
      form.set("meeting_id", id);
      return changeRabnmQueue({ data: form });
    },
    onSettled: async () => refreshRabnm(client, id),
  });

  const changeCalling = useMutation({
    mutationFn: async (input: Parameters<typeof editMeetingCalling>[0]["data"]) => {
      const result = await editMeetingCalling({ data: input });
      if (result.error) throw new Error(result.error);
    },
    onSettled: () => refreshCallingPlanning(client, id),
  });

  const query = meetingRabnmQuery(id);
  const reorder = useMutation({
    mutationFn: async (input: Parameters<typeof editWardBusinessSectionOrder>[0]["data"]) => {
      const result = await editWardBusinessSectionOrder({ data: input });
      if (result.error) throw new Error(result.error);
    },
    onMutate: async ({ order }) => {
      await client.cancelQueries({ queryKey: query.queryKey, exact: true });
      const previous = client.getQueryData(query.queryKey);
      if (previous?.status !== "ready") return;
      const optimistic = client.setQueryData(query.queryKey, { ...previous, sectionOrder: order, savedSectionOrder: order });
      return { previous, optimistic };
    },
    onSettled: async (_data, error, _input, snapshot) => {
      if (snapshot && error && client.getQueryData(query.queryKey) === snapshot.optimistic) {
        client.setQueryData(query.queryKey, snapshot.previous);
      }
      await refreshRabnm(client, id);
    },
  });

  if (data.status !== "ready") return null;

  return (
    <section className="grid gap-3">
      <h2 className="font-display text-xl">Ward Business</h2>
      {data.canEditCallings && (
        <details>
          <summary className="w-fit cursor-pointer underline">Reorder sections</summary>
          <DragReorderGroup ids={data.sectionOrder} optimistic={false} onReorder={(order) => {
            if (!reorder.isPending && isWardBusinessSectionOrder(order)) {
              reorder.mutate({ meetingId: id, expected: data.savedSectionOrder, order });
            }
          }}>
            {(order) => <ol className="my-2 grid gap-2">{order.map((key) => <SortableSection key={key} id={key} busy={reorder.isPending} />)}</ol>}
          </DragReorderGroup>
        </details>
      )}
      {reorder.isError && <p role="alert">{reorder.error.message}</p>}
      {data.sectionOrder.map((key) => {
        const callings = data.callingItems.filter((item) => item.type === key);
        const assigned = key === "release" || key === "new_calling" ? [] : data.assigned[key];
        if (!callings.length && !assigned.length) return null;
        return (
          <section key={key} className="grid gap-2">
            <h3 className="font-display text-lg">{sectionLabel(key)}</h3>
            <ul className="grid gap-2">
              {callings.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded border border-rule bg-surface p-3">
                  <span>{[item.people.map(({ name }) => name).join(", "), item.calling_name, item.detail].filter(Boolean).join(" · ")}</span>
                  {data.canEditCallings && item.calling_planning_id && (
                    <button type="button" className="underline" disabled={changeCalling.isPending} onClick={() => {
                      if (!item.calling_planning_id || (item.type !== "new_calling" && item.type !== "release")) return;
                      changeCalling.mutate({ meetingId: id, planId: item.calling_planning_id, side: item.type, action: "return", itemId: item.id });
                    }}>Return to calling planning</button>
                  )}
                </li>
              ))}
              {assigned.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded border border-rule bg-surface p-3">
                  {itemLabel(item)}
                  <button type="button" className="underline" disabled={move.isPending}
                    onClick={() => move.mutate({ action: "return", planId: item.id })}>Return to queue</button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {data.canEditCallings && data.callingPool.length > 0 && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
          event.preventDefault();
          const selected = new FormData(event.currentTarget).get("calling_change");
          const option = data.callingPool.find(({ planId, side }) => `${planId}:${side}` === selected);
          if (option) changeCalling.mutate({
            meetingId: id, planId: option.planId, side: option.side, personId: option.personId, action: "place",
          });
        }}>
          <label className="grid gap-1">Planned calling or release
            <select name="calling_change" defaultValue="" required disabled={changeCalling.isPending} className="rounded border border-rule bg-surface px-2 py-2">
              <option value="">Choose an item</option>
              {data.callingPool.map(({ planId, side, person, calling }) => (
                <option key={`${planId}:${side}`} value={`${planId}:${side}`}>
                  {side === "release" ? "Release" : "Calling"} · {person} · {calling}
                </option>
              ))}
            </select>
          </label>
          <button className="rounded bg-accent px-3 py-2 text-paper" disabled={changeCalling.isPending}>Add to meeting</button>
        </form>
      )}
      {changeCalling.isError && <p role="alert">{changeCalling.error.message}</p>}
      <Link to="/rabnm-planning" className="w-fit underline">Manage recognitions and advancements</Link>
      {Object.values(data.pool).some((group) => group.length) && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
          event.preventDefault();
          const selected = new FormData(event.currentTarget).get("plan");
          if (typeof selected === "string") move.mutate({ action: "place", planId: selected });
        }}>
          <label className="grid gap-1">Planned recognition or advancement
            <select name="plan" defaultValue="" required disabled={move.isPending} className="rounded border border-rule bg-surface px-2 py-2">
              <option value="">Choose an item</option>
              {RABNM_PLANNING_TYPES.filter(({ value }) => data.pool[value].length).map(({ value, label }) => (
                <optgroup key={value} label={label}>
                  {data.pool[value].map((item) => <option key={item.id} value={item.id}>{itemLabel(item)}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <button className="rounded bg-accent px-3 py-2 text-paper" disabled={move.isPending}>Add to meeting</button>
        </form>
      )}
      {(move.data?.error || move.isError) && <p role="alert">{move.data?.error ?? "Could not update Ward Business."}</p>}
    </section>
  );
}

function sectionLabel(key: string) {
  if (key === "release") return "Releases";
  if (key === "new_calling") return "Callings";
  return RABNM_PLANNING_TYPES.find(({ value }) => value === key)?.label ?? key;
}

function SortableSection({ id, busy }: { id: string; busy: boolean }) {
  const { rowProps, handleProps } = useSortableRow(id);
  return (
    <li {...rowProps} className="flex items-center gap-2 rounded border border-rule bg-surface p-2">
      <DragHandle {...handleProps} disabled={busy} aria-label={`Reorder ${sectionLabel(id)}`} />
      {sectionLabel(id)}
    </li>
  );
}
