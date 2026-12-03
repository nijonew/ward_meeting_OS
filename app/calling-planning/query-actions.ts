"use server";

import {
  getAllCallingPlanningRows,
  getOpenCallingPlanningCallingIds,
  type CallingPlanningRow,
} from "@/lib/data/calling-planning";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";

/**
 * The read half of `/calling-planning`, exposed as a Server Action so
 * TanStack Query can use it as a `queryFn` from the browser
 * (2026-12-02).
 *
 * **Deliberately a Server Action rather than a direct browser Supabase
 * query.** `lib/supabase/client.ts` (a browser client) has existed
 * unused in this repo for a long time, and querying `calling_planning`
 * straight from the browser would cut out the Vercel function hop
 * entirely -- but `calling_planning` has no RLS policy in *any*
 * tracked migration (it predates this repo's migration history, like
 * several other tables -- see PROJECT_CONTEXT.md's long record of
 * undocumented policies and CHECK constraints surfacing in
 * production). With no way to confirm from the code what the browser
 * is actually allowed to read, moving this read client-side would be
 * guessing at a security boundary. Going through a Server Action keeps
 * the `calling_planning` feature check exactly where it already was,
 * and keeps one implementation of the query.
 *
 * Caching it client-side is where the real win is either way: the
 * expensive part was never this query, it was re-rendering the whole
 * page (auth + 6 fetches + the meeting auto-generate/archive sweep
 * that `getUpcomingMeetings` runs) on every navigation and every save.
 */
export async function fetchCallingPlanningRows(callingId?: string): Promise<CallingPlanningRow[]> {
  const { user, profile } = await getSessionUser();
  if (!user || !hasFeature(profile, "calling_planning")) return [];
  return getAllCallingPlanningRows(callingId);
}

/**
 * The read half of the "approved" backfill prompt (CallingPlanningTable)
 * -- see `getOpenCallingPlanningCallingIds`'s own comment for why this
 * has to be a real server round trip rather than a client-side check
 * against whatever rows are already in the browser's own query cache.
 */
export async function fetchOpenCallingPlanningCallingIds(callingIds: string[]): Promise<string[]> {
  const { user, profile } = await getSessionUser();
  if (!user || !hasFeature(profile, "calling_planning")) return [];
  return getOpenCallingPlanningCallingIds(callingIds);
}
