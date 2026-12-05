"use client";

import { useState, useTransition } from "react";
import { archiveReminder, unarchiveReminder } from "@/app/reminders/actions";

/** Plain button + direct server-action call -- same pattern every
 *  other one-shot list-row action in this app uses (e.g.
 *  RotationGroupList.tsx's own Remove button), not a real `<form>`,
 *  since this sits inside a plain list, not a form. */
export function ArchiveReminderButton({ id, archived }: { id: string; archived: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const toggle = () => {
    startTransition(async () => {
      const result = archived ? await unarchiveReminder(id) : await archiveReminder(id);
      setError("error" in result ? result.error : null);
    });
  };

  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        className="text-xs text-ink-muted underline hover:text-ink disabled:opacity-50"
      >
        {pending ? "Saving..." : archived ? "Unarchive" : "Archive"}
      </button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </span>
  );
}
