import { queryOptions } from "@tanstack/react-query";
import { getAnnouncementEditor, getAnnouncementInbox } from "./announcement-manager.functions";
import { listPublicAnnouncements } from "./public-announcements.functions";
import { announcementInboxKey, announcementsKey } from "./announcement-cache";

export const publicAnnouncementsQuery = queryOptions({
  queryKey: [...announcementsKey, "public"],
  queryFn: () => listPublicAnnouncements(),
});
export const announcementInboxQuery = queryOptions({
  queryKey: announcementInboxKey,
  queryFn: () => getAnnouncementInbox(),
});

export function announcementEditorQuery(id?: string) {
  return queryOptions({
    queryKey: [...announcementsKey, "editor", id ?? null],
    queryFn: () => getAnnouncementEditor({ data: id }),
  });
}
