import { insertCancellationWindow, parseCancellationWindow, removeCancellationWindow } from "./meeting-cancellation-write";
import { applyMeetingCancellations, readMeetingCancellations, type MeetingCancellationRow } from "./meeting-cancellation-service";
import { createClient } from "@/lib/supabase/server";

export type { MeetingCancellationRow } from "./meeting-cancellation-service";

export async function getMeetingCancellations(): Promise<MeetingCancellationRow[]> {
  return readMeetingCancellations(await createClient());
}

export async function addMeetingCancellation(formData: FormData) {
  const window = parseCancellationWindow(formData);
  if ("error" in window) return window;
  return insertCancellationWindow(await createClient(), window);
}

export async function deleteMeetingCancellation(id: string) {
  return removeCancellationWindow(await createClient(), id);
}

export async function sweepMeetingCancellations(): Promise<void> {
  return applyMeetingCancellations(await createClient());
}
