import { queryOptions } from "@tanstack/react-query";
import { getMeetingTools } from "./meeting-tools.functions";
import { getMeetingReminderDraft, listReminderMeetings } from "./meeting-reminder.functions";

export const meetingToolsQuery = queryOptions({
  queryKey: ["meeting-tools"],
  queryFn: () => getMeetingTools(),
});

export const reminderMeetingsQuery = queryOptions({
  queryKey: ["meeting-reminder-email", "meetings"],
  queryFn: () => listReminderMeetings(),
});

export function meetingReminderDraftQuery(id: string) {
  return queryOptions({
    queryKey: ["meeting-reminder-email", "draft", id],
    queryFn: () => getMeetingReminderDraft({ data: id }),
  });
}
