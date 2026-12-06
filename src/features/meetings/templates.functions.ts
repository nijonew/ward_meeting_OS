import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { readApplicableElements, readPlannedElements, readTemplateElements } from "@/lib/data/meeting-elements-read";
import { meetingFeature } from "@/lib/data/meeting-features";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";
import { isMeetingId, readPrivateMeeting } from "./private-meeting.server";
import { isTemplateFormat, templateSearch, type TemplateEdit, type TemplateScope } from "./template.shared";

async function defaultTemplateAccess() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return { status: "signed-out" } as const;
  if (!hasFeature(profile, "meeting_templates_admin")) return { status: "forbidden" } as const;
  return { status: "ready", supabase } as const;
}

async function meetingTemplateAccess(id: string) {
  const access = await readPrivateMeeting(id);
  if (access.status !== "ready") return access;
  const { profile, meeting } = access;
  if (!hasFeature(profile, meetingFeature(meeting.slug, "planning")) && !hasFeature(profile, meetingFeature(meeting.slug, "template"))) {
    return { status: "forbidden" } as const;
  }
  if (meeting.stage === "archived") return { status: "archived" } as const;
  return access;
}

export const getDefaultMeetingTemplate = createServerFn({ method: "GET" })
  .validator(templateSearch)
  .handler(async ({ data: search }) => {
    const access = await defaultTemplateAccess();
    if (access.status !== "ready") return access;
    const { supabase } = access;
    const { data: types, error } = await supabase.from("meeting_types").select("id, name, slug").order("name");
    if (error) throw new Error("Could not load meeting types.");
    const selected = types.find(({ slug }) => slug === search.type) ??
      types.find(({ slug }) => slug === "sacrament-meeting") ?? types[0];
    if (!selected) return { status: "empty" } as const;
    const format = selected.slug === "sacrament-meeting" ? search.format ?? "standard" : null;
    const [available, included] = await Promise.all([
      readApplicableElements(supabase, selected.id), readTemplateElements(supabase, selected.id, format),
    ]);
    return { status: "ready", types, selected, format, available, included } as const;
  });

export const getMeetingAgendaTemplate = createServerFn({ method: "GET" })
  .validator((id: string) => isMeetingId(id) ? id : null)
  .handler(async ({ data: id }) => {
    if (!id) return { status: "missing" } as const;
    const access = await meetingTemplateAccess(id);
    if (access.status !== "ready") return access;
    const { supabase, meeting, profile } = access;
    const [available, included] = await Promise.all([
      readApplicableElements(supabase, meeting.typeId), readPlannedElements(supabase, id),
    ]);
    return { status: "ready", meeting, canEditDefaults: hasFeature(profile, "meeting_templates_admin"), available, included } as const;
  });

function validateTemplateEdit(input: { scope: TemplateScope; edit: TemplateEdit }) {
  if (!input?.scope || !input?.edit) throw new Error("Invalid agenda edit.");
  const { scope, edit } = input;
  if ("meetingId" in scope ? !isMeetingId(scope.meetingId) :
    !isMeetingId(scope.typeId) || (scope.format !== null && !isTemplateFormat(scope.format))) throw new Error("Invalid template scope.");
  if (edit.action === "add" && isMeetingId(edit.elementId)) return input;
  if (edit.action === "remove" && isMeetingId(edit.rowId)) return input;
  if (edit.action === "slots" && isMeetingId(edit.rowId) && Number.isSafeInteger(edit.count) && edit.count >= 1) return input;
  if (edit.action === "reorder" && Array.isArray(edit.expected) && Array.isArray(edit.order) &&
    edit.expected.every(isMeetingId) && edit.order.every(isMeetingId)) return input;
  if (edit.action === "publish" && "meetingId" in scope) return input;
  throw new Error("Invalid agenda edit.");
}

export const changeMeetingTemplate = createServerFn({ method: "POST" })
  .validator(validateTemplateEdit)
  .handler(async ({ data: { scope, edit } }) => {
    const access = "meetingId" in scope ? await meetingTemplateAccess(scope.meetingId) : await defaultTemplateAccess();
    if (access.status !== "ready") return { error: "You can’t edit this agenda." };
    const { error } = await access.supabase.rpc("edit_meeting_template", {
      p_action: edit.action,
      ...("meetingId" in scope ? { p_meeting_id: scope.meetingId } : { p_type_id: scope.typeId, p_format: scope.format }),
      ...(edit.action === "add" ? { p_element_id: edit.elementId } : {}),
      ...(edit.action === "remove" || edit.action === "slots" ? { p_row_id: edit.rowId } : {}),
      ...(edit.action === "slots" ? { p_count: edit.count } : {}),
      ...(edit.action === "reorder" ? { p_expected: edit.expected, p_order: edit.order } : {}),
    });
    return error ? { error: error.message } : {};
  });
