import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { useState } from "react";
import { ImageUploadField } from "@/components/ImageUploadField";
import { submitFeedback } from "./feedback.functions";

export function FeedbackWidget() {
  const [open, setOpen] = useState(false);
  const pathname = useLocation({ select: (location) => location.pathname });
  const client = useQueryClient();
  const send = useMutation({
    mutationFn: async (form: FormData) => {
      const result = await submitFeedback({ data: form });
      if (result.error) throw new Error(result.error);
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["admin-grid-page", "feedback"] });
      void client.invalidateQueries({ queryKey: ["admin-grid", "feedback"] });
    },
  });

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="fixed bottom-4 right-4 z-40 rounded-full border border-rule bg-surface px-4 py-2 text-caption text-ink-muted shadow-sm hover:text-ink">
        Send feedback
      </button>
    );
  }

  function close() {
    setOpen(false);
    send.reset();
  }

  return (
    <section aria-label="Feedback" className="fixed inset-x-4 bottom-4 z-40 rounded border border-rule bg-surface p-4 shadow-lg sm:left-auto sm:w-80">
      {send.isSuccess ? (
        <div className="flex items-center justify-between gap-3 text-body">
          <p role="status">Feedback sent.</p>
          <button type="button" onClick={close} className="underline">Close</button>
        </div>
      ) : (
        <form className="grid gap-3" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          form.set("page_path", pathname);
          send.mutate(form);
        }}>
          <fieldset className="flex gap-4 text-body">
            <legend className="sr-only">Feedback type</legend>
            <label className="flex items-center gap-1.5"><input type="radio" name="type" value="bug" defaultChecked /> Bug</label>
            <label className="flex items-center gap-1.5"><input type="radio" name="type" value="suggestion" /> Suggestion</label>
          </fieldset>
          <label className="grid gap-1 text-body">
            What happened?
            <textarea name="body" required rows={4} maxLength={5000}
              className="rounded border border-rule bg-paper px-3 py-2" />
          </label>
          <ImageUploadField name="image" label="Screenshot (optional)" accept="image/png,image/jpeg,image/webp,image/gif" />
          {send.isError && <p role="alert" className="text-body text-danger">{send.error.message}</p>}
          <div className="flex items-center justify-between gap-3">
            <button type="button" onClick={close} disabled={send.isPending} className="text-body underline">Cancel</button>
            <button type="submit" disabled={send.isPending} className="rounded bg-accent px-3 py-2 text-body text-paper disabled:opacity-60">
              {send.isPending ? "Sending…" : "Send"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
