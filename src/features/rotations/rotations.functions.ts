import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { readCallingsForMeetingType } from "@/lib/data/rotation-callings-read";
import { gridColumnsFor } from "@/lib/data/rotation-grid-columns";
import {
  pushFixedRolesWithClient, pushRotationWithClient, readAllRotations, readAssignmentGrid, syncRotationMembershipWithClient,
} from "@/lib/data/rotation-workspace";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { isMeetingId } from "@/src/features/meetings/private-meeting.server";
import { createSessionClient } from "@/src/supabase.server";
import { isRotationDate, isRotationMeetingType, rotationSearch, type RotationCommand, type RotationResult } from "./rotations-shared";

async function rotationAccess() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return { status: "signed-out" } as const;
  if (!hasFeature(profile, "rotations")) return { status: "forbidden" } as const;
  return { status: "ready", supabase, userId: user.id } as const;
}

export const getRotationWorkspace = createServerFn({ method: "GET" }).handler(async () => {
  const access = await rotationAccess();
  if (access.status !== "ready") return access;
  const rotations = (await readAllRotations(access.supabase))
    .filter(({ element_key }) => element_key !== "presiding" && element_key !== "conducting");
  const typeIds = [...new Set(rotations.map(({ meeting_type_id }) => meeting_type_id))];
  const callingsByType = Object.fromEntries(await Promise.all(typeIds.map(async (id) =>
    [id, await readCallingsForMeetingType(access.supabase, id)] as const,
  )));
  return { status: "ready", userId: access.userId, rotations, callingsByType } as const;
});

export const getRotationGrid = createServerFn({ method: "GET" }).validator(rotationSearch).handler(async ({ data }) => {
  const access = await rotationAccess();
  if (access.status !== "ready") return access;
  const today = getMountainTimeNow().dateIso;
  const defaultThrough = new Date(`${today}T00:00:00Z`);
  defaultThrough.setUTCDate(defaultThrough.getUTCDate() + 90);
  const through = data.through ?? defaultThrough.toISOString().slice(0, 10);
  const grid = await readAssignmentGrid(access.supabase, data.type ?? "sacrament-meeting", through);
  return { status: "ready", through, today, ...grid } as const;
});

function validateCommand(command: RotationCommand) {
  if (!command || typeof command !== "object") throw new Error("Invalid rotation change.");
  switch (command.action) {
    case "save":
      if (isRotationMeetingType(command.type) && Array.isArray(command.edits) && command.edits.length > 0 &&
        command.edits.every((edit) => edit && isMeetingId(edit.meeting_id) &&
          gridColumnsFor(command.type).some(({ key }) => key === edit.role) &&
          (edit.calling_id === null || isMeetingId(edit.calling_id)) &&
          (edit.expected_person_id === null || isMeetingId(edit.expected_person_id)))) return command;
      break;
    case "fixed":
      if (isRotationDate(command.date)) return command;
      break;
    case "push":
      if (isMeetingId(command.rotationId) && isRotationDate(command.date)) return command;
      break;
    case "sync":
      if (isMeetingId(command.rotationId)) return command;
      break;
    case "add":
      if (isMeetingId(command.rotationId) && isMeetingId(command.callingId)) return command;
      break;
    case "remove":
      if (isMeetingId(command.rotationId) && isMeetingId(command.memberId)) return command;
      break;
    case "reorder":
      if (isMeetingId(command.rotationId) && Array.isArray(command.ids) && command.ids.every(isMeetingId)) return command;
      break;
  }
  throw new Error("Invalid rotation change.");
}

export const changeRotation = createServerFn({ method: "POST" })
  .validator(validateCommand)
  .handler(async ({ data }: { data: RotationCommand }): Promise<RotationResult> => {
    const access = await rotationAccess();
    if (access.status !== "ready") return { error: "Your account cannot manage assignment rotations." };
    const { supabase } = access;

    switch (data.action) {
      case "save": {
        const distinct = new Set(data.edits.map(({ meeting_id, role }) => `${meeting_id}::${role}`));
        if (distinct.size !== data.edits.length) return { error: "Each assignment can only be changed once per save." };
        const { data: clearedVacant, error } = await supabase.rpc("save_rotation_grid", { p_type: data.type, p_edits: data.edits });
        return error ? { error: error.message } : { clearedVacant };
      }
      case "fixed":
        return pushFixedRolesWithClient(supabase, data.date);
      case "push":
        return pushRotationWithClient(supabase, data.rotationId, data.date);
      case "sync":
        return syncRotationMembershipWithClient(supabase, data.rotationId);
      case "reorder": {
        const { error } = await supabase.rpc("reorder_rotation_members", { p_rotation_id: data.rotationId, p_members: data.ids });
        return error ? { error: error.message } : {};
      }
      case "remove": {
        const { error } = await supabase.from("rotation_members").delete().eq("rotation_id", data.rotationId).eq("id", data.memberId);
        return error ? { error: error.message } : {};
      }
      case "add": {
        const { data: rotation, error } = await supabase.from("rotations")
          .select("meeting_type_id,rotation_members(calling_id,sort_order)").eq("id", data.rotationId).maybeSingle();
        if (error || !rotation) return { error: "Could not load the rotation." };
        const callings = await readCallingsForMeetingType(supabase, rotation.meeting_type_id);
        if (!callings.some(({ id }) => id === data.callingId)) return { error: "Choose an active calling associated with this meeting." };
        if (rotation.rotation_members.some(({ calling_id }) => calling_id === data.callingId)) return {};
        const sortOrder = Math.max(-1, ...rotation.rotation_members.map(({ sort_order }) => sort_order)) + 1;
        const { error: insertError } = await supabase.from("rotation_members").insert({
          rotation_id: data.rotationId, calling_id: data.callingId, person_id: null, sort_order: sortOrder,
        });
        return insertError ? { error: insertError.message } : {};
      }
    }
  });
