"use server";

import { getAdminTableConfig } from "@/lib/admin/registry";
import { getAdminGridData, type AdminGridData } from "@/lib/admin/table-data";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";

const EMPTY: AdminGridData = { rows: [], scopedFkOptions: {}, reverseLookupValues: {} };

/**
 * Sacrament Meeting Music Planning's own read action for
 * AdminTableEditor's TanStack Query cache (2026-12-02). Same shape as
 * `app/admin/[table]/query-actions.ts`, but gated on `sacrament_music`
 * (the Music planner feature) rather than
 * `table_admin_sacrament_music` -- the same deliberate split this
 * page's own update/insert/delete actions already use.
 *
 * Takes a `table` argument only so every `fetchRows` action shares
 * one signature, and deliberately ignores it -- the table is pinned
 * below. Honouring a caller-supplied table here would let this
 * page's narrower feature read any other admin table.
 *
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function fetchMusicGridData(_table?: string): Promise<AdminGridData> {
  const { profile } = await getSessionUser();
  if (!hasFeature(profile, "sacrament_music")) return EMPTY;

  const config = getAdminTableConfig("sacrament_music");
  if (!config) return EMPTY;

  return getAdminGridData(config);
}
