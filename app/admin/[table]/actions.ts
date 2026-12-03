"use server";

import { getSessionUser, hasFeature, type Feature } from "@/lib/supabase/get-session-user";
import { getAdminTableConfig } from "@/lib/admin/registry";
import type { AdminTableConfig } from "@/lib/admin/types";
import { insertAdminRow, updateAdminRow, deleteAdminRow } from "@/lib/admin/table-data";

type ActionResult = { success: true } | { error: string };

/**
 * Every generic admin action re-checks the table's own required
 * feature server-side rather than trusting the page that rendered the
 * button -- this file is the actual enforcement boundary, not
 * app/admin/[table]/page.tsx. Per-table now (2026-10-04, the user's
 * own request: "table admin for each table as a separate listing"),
 * not one blanket feature for every table.
 */
async function requireTableFeature(config: AdminTableConfig): Promise<ActionResult | null> {
  const { profile } = await getSessionUser();
  if (!hasFeature(profile, config.requiredFeature as Feature)) return { error: "Not authorized." };
  return null;
}

/**
 * These three deliberately do NOT revalidate `/admin/<table>` anymore
 * (2026-12-02). AdminTableEditor holds its rows in a TanStack Query
 * cache and updates that cache itself on a successful mutation, so
 * revalidating would buy nothing and cost exactly what moving to Query
 * was meant to avoid: a full server re-render of the page -- rows,
 * every column's live options, every foreign-key option list and every
 * reverse lookup -- on every single save.
 *
 * /announcements and /music wrap these same helpers in their own
 * actions and still revalidate, on purpose: those pages render real
 * content outside the grid that depends on what changed.
 */
export async function updateRow(
  table: string,
  id: string,
  patch: Record<string, unknown>
): Promise<ActionResult> {
  const config = getAdminTableConfig(table);
  if (!config) return { error: "Unknown table." };

  const denied = await requireTableFeature(config);
  if (denied) return denied;

  const result = await updateAdminRow(config, id, patch);
  return result;
}

export async function insertRow(table: string, patch: Record<string, unknown>): Promise<ActionResult> {
  const config = getAdminTableConfig(table);
  if (!config) return { error: "Unknown table." };

  const denied = await requireTableFeature(config);
  if (denied) return denied;

  const result = await insertAdminRow(config, patch);
  return result;
}

export async function deleteRow(table: string, id: string): Promise<ActionResult> {
  const config = getAdminTableConfig(table);
  if (!config) return { error: "Unknown table." };

  const denied = await requireTableFeature(config);
  if (denied) return denied;

  const result = await deleteAdminRow(config, id);
  return result;
}
