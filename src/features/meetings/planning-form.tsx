import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, type FormEvent, type ReactNode } from "react";
import { meetingKey } from "./meeting.queries";

export type Save = (form: FormData) => Promise<{ error?: string; success?: boolean }>;

/**
 * One real <form> per saveable piece of a meeting -- but once a piece
 * is part of a page's combined "Save All Changes" button (`formId`
 * set, `hideActions` true), it renders no border/button/status text
 * of its own: the parent drives it via form.requestSubmit() and
 * reports its own combined status instead. Still a fully real,
 * independent <form onSubmit>/mutation underneath -- requestSubmit()
 * fires this exact same handler, same as a real click on its own
 * (now-hidden) button would.
 */
export function PlanningForm({ id, formId, save, children, submitLabel = "Save", onChange, onSaved, hideActions, onStateChange }: {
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
