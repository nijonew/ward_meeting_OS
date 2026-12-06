import { createClient } from "@/lib/supabase/server";
import * as service from "./youth-activity-cancellation-service";
export type { YouthActivityCancellationRow } from "./youth-activity-cancellation-service";

export async function getYouthActivityCancellations() { return service.getYouthActivityCancellations(await createClient()); }
export async function addYouthActivityCancellation(form: FormData) { return service.addYouthActivityCancellation(await createClient(), form); }
export async function deleteYouthActivityCancellation(id: string) { return service.deleteYouthActivityCancellation(await createClient(), id); }
export async function sweepYouthActivityCancellations() { return service.sweepYouthActivityCancellations(await createClient()); }
