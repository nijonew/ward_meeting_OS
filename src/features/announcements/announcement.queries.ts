import { queryOptions } from "@tanstack/react-query";
import { getAnnouncementEditor, getAnnouncementInbox } from "./announcement-manager.functions";
import { listPublicAnnouncements } from "./public-announcements.functions";

export const announcementsKey = ["announcements"] as const;
export const publicAnnouncementsQuery = queryOptions({
  queryKey: [...announcementsKey, "public"],
  queryFn: () => listPublicAnnouncements(),
});
export const announcementInboxQuery = queryOptions({
  queryKey: [...announcementsKey, "inbox"],
  queryFn: () => getAnnouncementInbox(),
});

export function announcementEditorQuery(id?: string) {
  return queryOptions({
    queryKey: [...announcementsKey, "editor", id ?? null],
    queryFn: () => getAnnouncementEditor({ data: id }),
  });
}
