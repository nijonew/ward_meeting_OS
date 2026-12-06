import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";
import { meetingTools } from "./meeting-tools";

export const getHomeNavigation = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const { profile } = await readSessionUser(createSessionClient());
  return {
    verified: Boolean(profile?.isLinked),
    meetingPlanning: meetingTools.some(({ feature }) => hasFeature(profile, feature)),
    callingPlanning: hasFeature(profile, "calling_planning"),
    musicPlanning: hasFeature(profile, "sacrament_music"),
    submitAnnouncement: hasFeature(profile, "announcement_adding"),
    manageAnnouncements: hasFeature(profile, "announcement_management"),
    youthPlanning: hasFeature(profile, "youth_activity_planning"),
  };
});
