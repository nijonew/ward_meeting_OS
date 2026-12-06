import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";
import { meetingTools } from "./meeting-tools";

export const getMeetingTools = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const { user, profile } = await readSessionUser(createSessionClient());
  if (!user) return { status: "signed-out" } as const;
  return { status: "ready", tools: meetingTools.filter(({ feature }) => hasFeature(profile, feature)) } as const;
});
