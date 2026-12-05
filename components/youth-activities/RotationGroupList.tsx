"use client";

import { useTransition } from "react";
import { DragReorderGroup } from "@/components/drag-reorder/DragReorderGroup";
import { DragHandle } from "@/components/drag-reorder/DragHandle";
import { useSortableRow } from "@/lib/hooks/use-sortable-row";
import { useReorderAction } from "@/lib/hooks/use-reorder-action";
import { setRotationGroupOrder, removeRotationGroup } from "@/app/youth-activities/manage/rotations/actions";
import type { YouthActivityRotationMember } from "@/lib/data/youth-activity-schedule";

/**
 * Combined Activity Rotations' own member list -- the same drag-handle
 * pattern Assignment Rotations' `RotationMemberList.tsx` already uses
 * (2026-10-31, "apply broadly everywhere!"), just reordering plain
 * class names instead of resolved people/callings. A separate
 * component rather than reusing that one directly -- it's typed
 * against `RotationMember`'s `display_label`, this against a plain
 * `group_name` string, and the two rotation engines are deliberately
 * independent (see youth-activity-schedule.ts's own top comment).
 *
 * Highlights the member assigned THIS month (`thisMonthGroup`, from
 * the page's own `resolveByMonth` call) rather than an index-based
 * "next up" -- migration 118 dropped the advancing `next_index`
 * pointer this used to read in favor of by-month resolution, which has
 * no single "next" position of its own to point at.
 */
export function RotationGroupList({
  rotationId,
  members,
  thisMonthGroup,
}: {
  rotationId: string;
  members: YouthActivityRotationMember[];
  thisMonthGroup: string | null;
}) {
  const byId = new Map(members.map((m) => [m.id, m]));
  const { onReorder, error } = useReorderAction((orderedIds) => setRotationGroupOrder(rotationId, orderedIds));

  return (
    <>
      <DragReorderGroup ids={members.map((m) => m.id)} onReorder={onReorder}>
        {(orderedIds) => (
          <ul className="mt-2 flex flex-col gap-1.5">
            {orderedIds.map((id) => {
              const member = byId.get(id);
              if (!member) return null;
              return (
                <MemberRow key={id} member={member} isThisMonth={member.group_name === thisMonthGroup} />
              );
            })}
          </ul>
        )}
      </DragReorderGroup>
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </>
  );
}

function MemberRow({ member, isThisMonth }: { member: YouthActivityRotationMember; isThisMonth: boolean }) {
  const { rowProps, handleProps } = useSortableRow(member.id);
  const [pending, startTransition] = useTransition();

  const remove = () => {
    startTransition(() => {
      void removeRotationGroup(member.id);
    });
  };

  return (
    <li {...rowProps} className="flex items-center justify-between gap-2 rounded border border-rule/60 px-3 py-1.5 text-sm">
      <span className="flex items-center gap-2">
        <DragHandle {...handleProps} />
        <span className={isThisMonth ? "text-ink" : "text-ink-muted"}>{member.group_name}</span>
      </span>
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        className="text-xs text-danger/70 hover:text-danger disabled:opacity-50"
      >
        {pending ? "Removing..." : "Remove"}
      </button>
    </li>
  );
}
