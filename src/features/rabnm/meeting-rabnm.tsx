import { DragHandle } from "@/components/drag-reorder/DragHandle";
import { DragReorderGroup } from "@/components/drag-reorder/DragReorderGroup";
import { isWardBusinessSectionOrder } from "@/lib/data/ward-settings";
import type { ReactNode } from "react";
import { reorderProgram } from "@/src/features/meetings/optimistic-program-order";
import { useSortableRow } from "@/lib/hooks/use-sortable-row";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { RABNM_PLANNING_TYPES } from "@/lib/data/sacrament-constants";
import type { RabnmPlanningRow } from "@/lib/data/sacrament-rabnm-planning-read";
import { refreshCallingPlanning } from "@/src/features/callings/planning.queries";
import { changeRabnmQueue, editMeetingCalling, editWardBusinessItemOrder, editWardBusinessSectionOrder } from "./rabnm.functions";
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

  const reorderItems = useMutation({
    mutationFn: async (input: Parameters<typeof editWardBusinessItemOrder>[0]["data"]) => {
      const result = await editWardBusinessItemOrder({ data: input });
      if (result.error) throw new Error(result.error);
    },
    onMutate: async ({ section, order }) => {
      await client.cancelQueries({ queryKey: query.queryKey, exact: true });
      const previous = client.getQueryData(query.queryKey);
      if (previous?.status !== "ready") return;
      const optimistic = client.setQueryData(query.queryKey, {
        ...previous, items: { ...previous.items, [section]: reorderProgram(previous.items[section], order) },
      });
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
      <h2 className="font-display text-display-m">Ward Business</h2>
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
        const items = data.items[key];
        if (!items.length) return null;
        const sortable = items.length > 1 && data.canEditCallings;
        const unavailable = reorderItems.isPending || reorder.isPending || changeCalling.isPending || move.isPending;
        const ids = items.map(({ id }) => id);
        return (
          <section key={key} className="grid gap-2">
            <h3 className="font-display text-display-s">{sectionLabel(key)}</h3>
            <DragReorderGroup ids={ids} optimistic={false} onReorder={(order) => {
              if (sortable && !unavailable) reorderItems.mutate({ meetingId: id, section: key, expected: ids, order });
            }}>
              {() => <ul className="grid gap-2">
                {items.map((item) => {
                  const { id: itemId, calling_planning_id: callingPlan, rabnm_planning_id: recognitionPlan } = item;
                  const label = [item.baby_name, item.people.map(({ name }) => name).join(", "), item.calling_name, item.detail]
                    .filter(Boolean).join(" · ") || sectionLabel(key);
                  return (
                    <SortableWardBusinessItem key={itemId} id={itemId} label={label} sortable={sortable} busy={unavailable}>
                      <span>{label}</span>
                      {data.canEditCallings && callingPlan && (key === "new_calling" || key === "release") && (
                        <button type="button" className="underline" disabled={unavailable} onClick={() =>
                          changeCalling.mutate({ meetingId: id, planId: callingPlan, side: key, action: "return", itemId })
                        }>Return to calling planning</button>
                      )}
                      {data.canEditCallings && recognitionPlan && (
                        <button type="button" className="underline" disabled={unavailable}
                          onClick={() => move.mutate({ action: "return", planId: recognitionPlan })}>Return to queue</button>
                      )}
                    </SortableWardBusinessItem>
                  );
                })}
              </ul>}
            </DragReorderGroup>
            {reorderItems.variables?.section === key && reorderItems.isError &&
              <p role="alert">{reorderItems.error.message}</p>}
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
          <label className="grid min-w-0 flex-1 gap-1">Planned calling or release
            <select name="calling_change" defaultValue="" required disabled={changeCalling.isPending} className="w-full rounded border border-rule bg-surface px-2 py-2">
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
          <label className="grid min-w-0 flex-1 gap-1">Planned recognition or advancement
            <select name="plan" defaultValue="" required disabled={move.isPending} className="w-full rounded border border-rule bg-surface px-2 py-2">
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

function SortableWardBusinessItem({ id, label, sortable, busy, children }: {
  id: string; label: string; sortable: boolean; busy: boolean; children: ReactNode;
}) {
  const { rowProps, handleProps } = useSortableRow(id);
  return (
    <li {...rowProps} className="flex items-start gap-2 rounded border border-rule bg-surface p-3">
      {sortable && <DragHandle {...handleProps} disabled={busy} aria-label={`Reorder ${label}`} />}
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3">{children}</div>
    </li>
  );
}
