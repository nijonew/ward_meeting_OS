"use server";

import { getActivitiesForView, type ActivityView } from "@/lib/data/activity-views";
import type { YouthActivityRow } from "@/lib/data/youth-activities";
import { getSessionUser } from "@/lib/supabase/get-session-user";

/**
 * The read half of the four Youth Activities views, exposed as a Server
 * Action so ActivitiesTable can use it as a TanStack Query `queryFn`
 * (2026-12-02).
 *
 * Gated on the same condition the four pages themselves use -- signed
 * in AND verified (`profile.isLinked`, i.e. an admin has linked the
 * login to a real `people` row). That gate is what the 2026-11-25 fix
 * established for every one of these pages, after a report of
 * unverified accounts seeing youth data; a refetch has to honour it
 * too, not just the initial render.
 *
 * `skipSweeps` is deliberate and important: the page's own server
 * render already ran the generate/cancel/placeholder sweeps on entry,
 * and those sweeps WRITE (they create `youth_activities` rows and flip
 * cancellation flags). Re-running them on every background revalidate
 * -- including every window focus -- would turn an ordinary refresh
 * into repeated writes against real ward data.
 */
export async function fetchActivitiesForView(view: ActivityView): Promise<YouthActivityRow[]> {
  const { user, profile } = await getSessionUser();
  if (!user || !profile?.isLinked) return [];
  return getActivitiesForView(view, { skipSweeps: true });
}
