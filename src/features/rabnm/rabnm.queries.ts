import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { meetingKey } from "@/src/features/meetings/meeting.queries";
import { getRabnmForMeeting, getRabnmQueue } from "./rabnm.functions";

const rabnmKey = ["rabnm-planning"] as const;
export const rabnmQueueQuery = queryOptions({ queryKey: rabnmKey, queryFn: () => getRabnmQueue() });

export function meetingRabnmQuery(id: string) {
  return queryOptions({ queryKey: [...rabnmKey, id], queryFn: () => getRabnmForMeeting({ data: id }) });
}

export async function refreshRabnm(client: QueryClient, id?: string) {
  await Promise.all([
    client.invalidateQueries({ queryKey: rabnmKey }),
    ...(id ? [client.invalidateQueries({ queryKey: meetingKey(id) })] : []),
  ]);
}
