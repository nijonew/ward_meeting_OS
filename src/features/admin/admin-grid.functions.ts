import { callingGrantTools } from "./calling-grants.shared";
import { peopleAdminTools } from "./people-admin.shared";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { ADMIN_TABLES, getAdminTableConfig } from "@/lib/admin/registry";
import { deleteAdminRow, getAdminGridData, insertAdminRow, resolveColumnsWithLiveOptions, resolveForeignKeyOptions, updateAdminRow } from "@/lib/admin/table-service";
import { hasFeature, readSessionUser, type Feature } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";

const hiddenTables = new Set(["admin_select_options", "meeting_element_notes", "speaker_prayer_history_import", "youth_class_teachers", "ward_events"]);

// "Person callings" (/admin/person-callings, "Assign Callings" pre-migration)
// stays hidden from this index -- the user's own explicit request
// (2026-11-28, "we can hide the following features for now... Assign
// Callings"). Hiding the link doesn't touch access: the page and its
// write action are both still reachable and fully functional for
// anyone who already has the URL -- `peopleAdminTools` itself (the
// authorization source of truth in people-admin.functions.ts) is
// untouched, only this index's own display list is filtered.
const HIDDEN_PEOPLE_TOOL_IDS = new Set(["callings"]);

async function adminSession() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  return { supabase, ...await readSessionUser(supabase) };
}

export const getAdminTableIndex = createServerFn({ method: "GET" }).handler(async () => {
  const { user, profile } = await adminSession();
  if (!user) return { status: "signed-out" } as const;
  const tables = Object.values(ADMIN_TABLES).filter(({ table, requiredFeature }) =>
    !hiddenTables.has(table) && hasFeature(profile, requiredFeature as Feature),
  ).map(({ table, label }) => ({ table, label }));
  return {
    status: "ready",
    tables,
    canEditTemplates: hasFeature(profile, "meeting_templates_admin"),
    callingGrantTools: hasFeature(profile, "table_admin_callings") ? callingGrantTools : [],
    peopleTools: peopleAdminTools.filter(({ id, feature }) => !HIDDEN_PEOPLE_TOOL_IDS.has(id) && hasFeature(profile, feature)),
  } as const;
});

export type AdminGridRequest = { table: string; workspace: "admin" | "announcements" | "music" };
type AdminWrite = AdminGridRequest & (
  { action: "insert"; patch: Record<string, unknown> } |
  { action: "update"; id: string; patch: Record<string, unknown> } |
  { action: "delete"; id: string }
);

function validateGridRequest(input: AdminGridRequest) {
  if (typeof input?.table !== "string" || !["admin", "announcements", "music"].includes(input.workspace)) {
    throw new Error("Invalid table request.");
  }
  return input;
}

async function adminGridAccess(input: AdminGridRequest) {
  const { supabase, user, profile } = await adminSession();
  if (!user) return { status: "signed-out" } as const;
  const config = getAdminTableConfig(input.table);
  if (!config || (input.workspace === "announcements" && config.table !== "announcements")
    || (input.workspace === "music" && config.table !== "sacrament_music")) {
    return { status: "missing" } as const;
  }
  const feature = input.workspace === "music" ? "sacrament_music"
    : input.workspace === "announcements" ? "announcement_management" : config.requiredFeature as Feature;
  if (!hasFeature(profile, feature)) return { status: "denied" } as const;
  return { status: "ready", supabase, config, userId: user.id } as const;
}

// Grid cells come from PostgREST JSON, with column values defined by the registry.
export const getAdminGrid = createServerFn({ method: "GET", strict: { output: false } })
  .validator(validateGridRequest)
  .handler(async ({ data: input }) => {
    const access = await adminGridAccess(input);
    if (access.status !== "ready") return access;
    const { supabase, config, userId } = access;
    const [grid, columns, fkOptions] = await Promise.all([
      getAdminGridData(supabase, config),
      resolveColumnsWithLiveOptions(supabase, config.columns),
      resolveForeignKeyOptions(supabase, config.columns),
    ]);
    return { status: "ready", grid, columns, fkOptions, userId, label: config.label, archivedOnDelete: Boolean(config.archiveRpc) } as const;
  });

export const readAdminGridRows = createServerFn({ method: "GET", strict: { output: false } })
  .validator(validateGridRequest)
  .handler(async ({ data: input }) => {
    const access = await adminGridAccess(input);
    if (access.status !== "ready") return { rows: [], scopedFkOptions: {}, reverseLookupValues: {} };
    return getAdminGridData(access.supabase, access.config);
  });

export const writeAdminGridRow = createServerFn({ method: "POST" })
  .validator((input: AdminWrite) => {
    validateGridRequest(input);
    if (!["insert", "update", "delete"].includes(input.action)) throw new Error("Invalid table action.");
    if (input.action !== "insert" && (typeof input.id !== "string" || !input.id || input.id.length > 128)) {
      throw new Error("Invalid row identifier.");
    }
    if (input.action !== "delete" && (!input.patch || typeof input.patch !== "object" || Array.isArray(input.patch))) {
      throw new Error("Invalid row fields.");
    }
    return input;
  })
  .handler(async ({ data: input }): Promise<{ success?: true; error?: string }> => {
    const access = await adminGridAccess(input);
    if (access.status !== "ready") return { error: "You don’t have access to change this table." };
    const { config, supabase } = access;
    if (input.action === "delete") return deleteAdminRow(supabase, config, input.id);
    if (input.action === "insert") return insertAdminRow(supabase, config, input.patch);
    return updateAdminRow(supabase, config, input.id, input.patch);
  });
