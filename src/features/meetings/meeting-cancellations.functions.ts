import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { applyCancellationWindows, readMeetingCancellations } from "@/lib/data/meeting-cancellation-service";
import { insertCancellationWindow, parseCancellationWindow, removeCancellationWindow } from "@/lib/data/meeting-cancellation-write";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";
import { isMeetingId } from "./private-meeting.server";

async function cancellationAccess() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return { status: "signed-out" } as const;
  if (!hasFeature(profile, "meeting_cancellations")) return { status: "denied" } as const;
  return { status: "ready", supabase } as const;
}

export const getCancellationWindows = createServerFn({ method: "GET" }).handler(async () => {
  const access = await cancellationAccess();
  if (access.status !== "ready") return access;
  const windows = await readMeetingCancellations(access.supabase, { strict: true });
  return { status: "ready", windows } as const;
});

type CancellationResult = { success?: true; warning?: string; error?: string };

export const changeCancellationWindow = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected a cancellation form.");
    return form;
  })
  .handler(async ({ data: form }): Promise<CancellationResult> => {
    const access = await cancellationAccess();
    if (access.status !== "ready") return { error: "You can’t manage cancellation windows." };

    const action = form.get("action");
    if (action === "remove") {
      const id = form.get("window_id");
      if (!isMeetingId(id)) return { error: "Choose a cancellation window." };
      return removeCancellationWindow(access.supabase, id);
    }
    if (action !== "add") return { error: "Choose a cancellation action." };
    const window = parseCancellationWindow(form);
    if ("error" in window) return window;
    const result = await insertCancellationWindow(access.supabase, window);
    if (result.error) return result;

    const applied = await applyCancellationWindows(access.supabase, [window]);
    return applied
      ? { success: true }
      : { success: true, warning: "The window was saved. Some cancellations could not be applied yet." };
  });
