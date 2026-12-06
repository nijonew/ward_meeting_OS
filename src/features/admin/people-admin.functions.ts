import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { readArchivedPeople } from "@/lib/data/archived-people-read";
import { readCallingOptions } from "@/lib/data/calling-planning-read";
import { readMergeCandidates, readPersonMergeDetail } from "@/lib/data/merge-people-read";
import { readUnverifiedProfiles, readVerifiedProfiles } from "@/lib/data/profile-verification-read";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { isMeetingId } from "@/src/features/meetings/private-meeting.server";
import { createSessionClient } from "@/src/supabase.server";
import { peopleAdminTools, type PeopleAdminTool, type PeopleAdminWrite } from "./people-admin.shared";

async function peopleAccess(tool: PeopleAdminTool) {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return { status: "signed-out" } as const;
  const feature = peopleAdminTools.find(({ id }) => id === tool)?.feature;
  if (!feature || !hasFeature(profile, feature)) return { status: "forbidden" } as const;
  return { status: "ready", supabase } as const;
}

export const getPeopleAdminData = createServerFn({ method: "GET" })
  .validator((tool: PeopleAdminTool) => {
    if (!peopleAdminTools.some(({ id }) => id === tool)) throw new Error("Invalid people tool.");
    return tool;
  })
  .handler(async ({ data: tool }) => {
    const access = await peopleAccess(tool);
    if (access.status !== "ready") return access;
    const { supabase } = access;
    switch (tool) {
      case "archived":
        return { status: "ready", tool, people: await readArchivedPeople(supabase) } as const;
      case "merge":
        return { status: "ready", tool, people: await readMergeCandidates(supabase) } as const;
      case "verify": {
        const [profiles, verified, available] = await Promise.all([
          readUnverifiedProfiles(supabase),
          readVerifiedProfiles(supabase),
          supabase.from("people").select("id,name").eq("active", true)
            .is("archived_at", null).is("profile_id", null).order("name"),
        ]);
        if (available.error) throw new Error("Could not load people without linked logins.");
        return { status: "ready", tool, profiles, verified, people: available.data } as const;
      }
      case "callings": {
        const [people, callings] = await Promise.all([
          supabase.from("people").select("id,name").eq("active", true).is("archived_at", null).order("name"),
          readCallingOptions(supabase),
        ]);
        if (people.error) throw new Error("Could not load active people.");
        return { status: "ready", tool, people: people.data, callings } as const;
      }
    }
  });

export const getPeopleMergeComparison = createServerFn({ method: "GET" })
  .validator((selection: { keepId: string; removeId: string }) => {
    if (!isMeetingId(selection?.keepId) || !isMeetingId(selection?.removeId) || selection.keepId === selection.removeId) {
      throw new Error("Choose two different people.");
    }
    return selection;
  })
  .handler(async ({ data }) => {
    const access = await peopleAccess("merge");
    if (access.status !== "ready") return access;
    const [keep, remove] = await Promise.all([
      readPersonMergeDetail(access.supabase, data.keepId), readPersonMergeDetail(access.supabase, data.removeId),
    ]);
    return { status: "ready", keep, remove } as const;
  });

function validatePeopleWrite(input: PeopleAdminWrite) {
  if (input?.action === "restore" || input?.action === "delete") {
    if (isMeetingId(input.id)) return input;
  }
  if (input?.action === "verify" && isMeetingId(input.profileId) &&
      (input.personId === null || isMeetingId(input.personId)) && typeof input.name === "string") return input;
  if (input?.action === "callings" && isMeetingId(input.personId) && Array.isArray(input.changes) &&
      input.changes.every((change) => change && isMeetingId(change.id) && typeof change.assign === "boolean" &&
        (change.expected_holder_id === null || isMeetingId(change.expected_holder_id))) &&
      new Set(input.changes.map(({ id }) => id)).size === input.changes.length) return input;
  if (input?.action === "merge" && isMeetingId(input.keepId) && isMeetingId(input.removeId) && input.keepId !== input.removeId) return input;
  throw new Error("Invalid people update.");
}

export const changePeopleAdmin = createServerFn({ method: "POST" })
  .validator(validatePeopleWrite)
  .handler(async ({ data }): Promise<{ error?: string }> => {
    const tool = data.action === "restore" || data.action === "delete" ? "archived" : data.action;
    const access = await peopleAccess(tool);
    if (access.status !== "ready") return { error: "Your account cannot do this." };
    const { supabase } = access;

    switch (data.action) {
      case "restore":
      case "delete": {
        const query = data.action === "restore"
          ? supabase.from("people").update({ archived_at: null })
          : supabase.from("people").delete();
        const { data: person, error } = await query.eq("id", data.id).not("archived_at", "is", null).select("id").maybeSingle();
        if (error?.code === "23503") return { error: "Other records still refer to this person. Use Merge duplicate people to move those references." };
        if (error) return { error: error.message };
        return person ? {} : { error: "This person is no longer archived." };
      }
      case "verify": {
        if (data.personId ? Boolean(data.name.trim()) : !data.name.trim()) return { error: "Choose an existing person or enter a new name." };
        const { error } = await supabase.rpc("verify_person_login", {
          p_profile_id: data.profileId, p_person_id: data.personId, p_name: data.name,
        });
        return error ? { error: error.message } : {};
      }
      case "callings": {
        if (!data.changes.length) return {};
        const { error } = await supabase.rpc("save_person_calling_changes", { p_person_id: data.personId, p_changes: data.changes });
        return error ? { error: error.message } : {};
      }
      case "merge": {
        const { error } = await supabase.rpc("merge_people", { keep_id: data.keepId, remove_id: data.removeId });
        return error ? { error: error.message } : {};
      }
    }
  });
