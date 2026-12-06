import { queryOptions } from "@tanstack/react-query";
import { meetingKey } from "./meeting.queries";
import { getDefaultMeetingTemplate, getMeetingAgendaTemplate } from "./templates.functions";
import type { templateSearch } from "./template.shared";

export const defaultTemplateKey = ["default-meeting-templates"] as const;
export function defaultMeetingTemplateQuery(search: ReturnType<typeof templateSearch>) {
  return queryOptions({
    queryKey: [...defaultTemplateKey, search.type ?? null, search.format ?? null],
    queryFn: () => getDefaultMeetingTemplate({ data: search }),
  });
}

export function meetingAgendaTemplateQuery(id: string) {
  return queryOptions({
    queryKey: [...meetingKey(id), "agenda-template"],
    queryFn: () => getMeetingAgendaTemplate({ data: id }),
  });
}
