import { getSelectOptions } from "@/lib/data/select-options";
import { createClient } from "@/lib/supabase/server";
import { sweepPastAnnouncements } from "@/lib/data/announcements";
import * as service from "./table-service";
import type { AdminColumnConfig, AdminTableConfig } from "./types";

export type { AdminGridData, AdminRow } from "./table-service";

export async function getAdminRows(config: AdminTableConfig) {
  const supabase = await createClient();
  if (config.table === "announcements") await sweepPastAnnouncements(supabase);
  return service.getAdminRows(supabase, config);
}

export async function getAdminGridData(config: AdminTableConfig) {
  const supabase = await createClient();
  if (config.table === "announcements") await sweepPastAnnouncements(supabase);
  return service.getAdminGridData(supabase, config);
}

export async function getForeignKeyOptions(table: string, valueColumn: string, labelColumn: string) {
  const supabase = await createClient();
  return service.getForeignKeyOptions(supabase, table, valueColumn, labelColumn);
}

export async function getMeetingFkOptions(meetingTypeSlug?: string) {
  const supabase = await createClient();
  return service.getMeetingFkOptions(supabase, meetingTypeSlug);
}

export async function resolveColumnsWithLiveOptions(columns: AdminColumnConfig[]) {
  return Promise.all(columns.map(async (column) => column.type === "select" && column.optionsFrom
    ? { ...column, options: await getSelectOptions(column.optionsFrom, column.options ?? []) }
    : column));
}

export async function resolveForeignKeyOptions(columns: AdminColumnConfig[]) {
  const supabase = await createClient();
  return service.resolveForeignKeyOptions(supabase, columns);
}

export async function getScopedFkOptions(config: AdminTableConfig, rows: service.AdminRow[]) {
  const supabase = await createClient();
  return service.getScopedFkOptions(supabase, config, rows);
}

export async function getReverseLookupValues(config: AdminTableConfig, rows: service.AdminRow[]) {
  const supabase = await createClient();
  return service.getReverseLookupValues(supabase, config, rows);
}

export async function updateAdminRow(config: AdminTableConfig, id: string, patch: Record<string, unknown>) {
  const supabase = await createClient();
  return service.updateAdminRow(supabase, config, id, patch);
}

export async function insertAdminRow(config: AdminTableConfig, patch: Record<string, unknown>) {
  const supabase = await createClient();
  return service.insertAdminRow(supabase, config, patch);
}

export async function deleteAdminRow(config: AdminTableConfig, id: string) {
  const supabase = await createClient();
  return service.deleteAdminRow(supabase, config, id);
}
