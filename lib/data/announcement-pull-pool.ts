import { isAnnouncementExpired } from "./announcement-expiry";

export function availableAnnouncementPulls<T extends Parameters<typeof isAnnouncementExpired>[0] & { id: string }>(
  published: readonly T[],
  pulledIds: readonly string[],
  now: Parameters<typeof isAnnouncementExpired>[1],
): T[] {
  const added = new Set(pulledIds);
  return published.filter((announcement) => !added.has(announcement.id) && !isAnnouncementExpired(announcement, now));
}
