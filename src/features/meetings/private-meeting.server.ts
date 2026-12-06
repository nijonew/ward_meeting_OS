import { setResponseHeader } from "@tanstack/react-start/server";
import { MEETING_TYPE_LABELS, type MeetingTypeSlug } from "@/lib/types";
import { readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";

export function isMeetingId(id: unknown): id is string {
  return typeof id === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);
}

export async function readPrivateMeeting(id: string) {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return { status: "signed-out" } as const;

  const { data, error } = await supabase.from("meetings")
    .select("id, date, stage, cancelled, meeting_type_id, meeting_types!inner(slug, name)")
    .eq("id", id).maybeSingle();
  if (error) throw new Error("Could not load this meeting.");
  if (!data) return { status: "missing" } as const;

  const relation: { slug: string; name: string } | { slug: string; name: string }[] | null = data.meeting_types;
  const type = Array.isArray(relation) ? relation[0] : relation;
  if (!type || !Object.prototype.hasOwnProperty.call(MEETING_TYPE_LABELS, type.slug)) return { status: "missing" } as const;

  return {
    status: "ready",
    user,
    profile,
    supabase,
    meeting: {
      slug: type.slug as MeetingTypeSlug,
      title: type.name,
      date: data.date as string,
      cancelled: Boolean(data.cancelled),
      stage: data.stage as string,
      typeId: data.meeting_type_id as string,
    },
  } as const;
}
