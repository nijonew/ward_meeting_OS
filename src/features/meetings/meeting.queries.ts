import { queryOptions } from "@tanstack/react-query";
import { getCollaborativeMeeting } from "./collaborative.functions";
import { getConductingScript } from "./conducting.functions";
import { getMeetingPlanning } from "./planning.functions";
import { getMeetingShell } from "./meeting-shell.functions";
import { getPublicProgram } from "./public-program.functions";

import { meetingKey } from "./meeting-cache";

export function meetingShellQuery(id: string) {
  return queryOptions({
    queryKey: [...meetingKey(id), "shell"],
    queryFn: () => getMeetingShell({ data: id }),
    staleTime: 0,
    refetchOnMount: false,
  });
}

export { meetingDashboardKey, meetingKey } from "./meeting-cache";

export function planningQuery(id: string) {
  return queryOptions({
    queryKey: [...meetingKey(id), "planning"],
    queryFn: () => getMeetingPlanning({ data: id }),
    staleTime: 0,
    refetchOnMount: false,
  });
}

export function collaborativeQuery(id: string) {
  return queryOptions({
    queryKey: [...meetingKey(id), "collaborative"],
    queryFn: () => getCollaborativeMeeting({ data: id }),
    staleTime: 0,
    refetchOnMount: false,
  });
}

export function conductingQuery(id: string) {
  return queryOptions({
    queryKey: [...meetingKey(id), "conducting"],
    queryFn: () => getConductingScript({ data: id }),
    staleTime: 0,
    refetchOnMount: false,
    refetchInterval: 8_000,
  });
}

export function publicProgramQuery(id: string) {
  return queryOptions({
    queryKey: [...meetingKey(id), "public-program"],
    queryFn: () => getPublicProgram({ data: id }),
    staleTime: 0,
    refetchOnMount: false,
  });
}
