import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { readCallingOptions } from "@/lib/data/calling-planning-read";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { isMeetingId } from "@/src/features/meetings/private-meeting.server";
import { createSessionClient } from "@/src/supabase.server";
import { groupCallingGrantFeatures, type GrantEdit, type GrantScope } from "./calling-grants.shared";

async function grantAccess() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return { status: "signed-out" } as const;
  if (!hasFeature(profile, "table_admin_callings")) return { status: "forbidden" } as const;
  return { status: "ready", supabase } as const;
}

export const getCallingGrantOptions = createServerFn({ method: "GET" }).handler(async () => {
  const access = await grantAccess();
  if (access.status !== "ready") return access;
  const [callings, catalog] = await Promise.all([
    readCallingOptions(access.supabase),
    access.supabase.rpc("calling_feature_checklist_catalog"),
  ]);
  if (catalog.error) throw new Error("Could not load the feature catalog.");
  return { status: "ready", callings, categories: groupCallingGrantFeatures(catalog.data) } as const;
});

function isFeatureKey(value: unknown): value is string {
  return typeof value === "string" && /^[a-z][a-z0-9_]{0,99}$/.test(value);
}

function validateScope(scope: GrantScope) {
  if (scope?.by === "calling" && isMeetingId(scope.id)) return scope;
  if (scope?.by === "feature" && isFeatureKey(scope.id)) return scope;
  throw new Error("Invalid calling permission editor.");
}

export const getCallingGrants = createServerFn({ method: "GET" })
  .validator(validateScope)
  .handler(async ({ data: scope }) => {
    const access = await grantAccess();
    if (access.status !== "ready") return access;
    const { supabase } = access;
    if (scope.by === "calling") {
      const { data, error } = await supabase.from("calling_features").select("feature_key").eq("calling_id", scope.id);
      if (error) throw new Error("Could not load calling permissions.");
      return { status: "ready", selected: data.map(({ feature_key }) => feature_key as string) } as const;
    }
    const { data, error } = await supabase.from("calling_features").select("calling_id").eq("feature_key", scope.id);
    if (error) throw new Error("Could not load callings for this feature.");
    return { status: "ready", selected: data.map(({ calling_id }) => calling_id as string) } as const;
  });

export const saveCallingGrants = createServerFn({ method: "POST" })
  .validator((input: { scope: GrantScope; edits: GrantEdit[] }) => {
    const scope = validateScope(input?.scope);
    if (!Array.isArray(input.edits) || input.edits.length > 1000 || !input.edits.every((item) =>
      item && typeof item.enabled === "boolean" && (scope.by === "calling" ? isFeatureKey(item.id) : isMeetingId(item.id)))) {
      throw new Error("Invalid calling permission changes.");
    }
    return { scope, edits: input.edits };
  })
  .handler(async ({ data: { scope, edits } }) => {
    const access = await grantAccess();
    if (access.status !== "ready") return { error: "Your account cannot manage calling permissions." };
    if (!edits.length) return {};
    const changes = edits.map(({ id, enabled }) => ({
      calling_id: scope.by === "calling" ? scope.id : id,
      feature_key: scope.by === "feature" ? scope.id : id,
      enabled,
    }));
    const { error } = await access.supabase.rpc("save_calling_feature_changes", { p_changes: changes });
    return error ? { error: error.message } : {};
  });
