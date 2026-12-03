"use server";

import { getAdminTableConfig } from "@/lib/admin/registry";
import { getAdminGridData, type AdminGridData } from "@/lib/admin/table-data";
import { getSessionUser, hasFeature, type Feature } from "@/lib/supabase/get-session-user";

const EMPTY: AdminGridData = { rows: [], scopedFkOptions: {}, reverseLookupValues: {} };

/**
 * The read half of a Table Admin grid, exposed as a Server Action so
 * AdminTableEditor can use it as a TanStack Query `queryFn`
 * (2026-12-02).
 *
 * Re-checks the table's own required feature here rather than trusting
 * the page that rendered the grid -- exactly the same enforcement
 * boundary (and the same per-table feature) as `./actions.ts`'s
 * update/insert/delete. Returns empty rather than throwing when the
 * caller isn't allowed, so an unauthorized refetch degrades to an
 * empty grid instead of an error boundary.
 *
 * `/announcements` and `/music` render this same component against the
 * same tables but gate on their own features (`announcement_management`
 * / `sacrament_music`), so each has its own sibling of this file --
 * the component takes whichever one applies as a `fetchRows` prop,
 * mirroring how it already takes `onUpdate`/`onInsert`/`onDelete`.
 */
export async function fetchAdminGridData(table: string): Promise<AdminGridData> {
  const config = getAdminTableConfig(table);
  if (!config) return EMPTY;

  const { profile } = await getSessionUser();
  if (!hasFeature(profile, config.requiredFeature as Feature)) return EMPTY;

  return getAdminGridData(config);
}
