import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { resolveHymnTitle } from "@/lib/data/hymnal-shared";
import { findOrCreateMeeting } from "@/lib/data/meeting-creation";
import { parseBulkMusicText } from "@/lib/data/music-parsing";
import { readActivePeople } from "@/lib/data/people-read";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";

async function musicAccess() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  return user && hasFeature(profile, "sacrament_music") ? { supabase, userId: user.id } : null;
}

export const getMusicPeople = createServerFn({ method: "GET" }).handler(async () => {
  const access = await musicAccess();
  return access ? readActivePeople(access.supabase) : [];
});

export const submitMusicPaste = createServerFn({ method: "POST" })
  .validator((text: string) => {
    if (typeof text !== "string" || text.length > 100_000) throw new Error("Paste up to 100,000 characters at a time.");
    return text;
  })
  .handler(async ({ data: text }) => {
    const access = await musicAccess();
    if (!access) return { error: "You don’t have access to enter music." };
    const { supabase, userId } = access;
    const parsed = parseBulkMusicText(text, await readActivePeople(supabase));
    const valid = parsed.filter((row) => row.errors.length === 0 && row.dateIso && row.type);
    if (!valid.length) return { error: "No valid rows to submit." };

    const hymnal = valid.some((row) => row.hymnNumber && !row.pieceName)
      ? await supabase.from("hymnal_songs").select("songbook, number, title")
      : null;
    if (hymnal?.error) return { error: "Could not load hymn titles." };

    const meetings = new Map<string, string>();
    for (const date of [...new Set(valid.map((row) => row.dateIso!))].sort()) {
      const id = await findOrCreateMeeting(supabase, date, "sacrament-meeting");
      if (!id) return { error: `Could not find or create a meeting for ${date}. No music was saved.` };
      meetings.set(date, id);
    }
    const { error } = await supabase.from("sacrament_music").insert(valid.map((row) => ({
      meeting_id: meetings.get(row.dateIso!),
      type: row.type,
      hymn_number: row.hymnNumber,
      piece_name: row.pieceName || (row.hymnNumber ? resolveHymnTitle(row.hymnNumber, hymnal?.data ?? []) : null),
      individual_id: row.matchedIndividualId,
      group_name: row.groupName || (row.matchedIndividualId ? null : row.performerText),
      accompanist_id: row.matchedAccompanistId,
      status: "published",
      submitted_by: userId,
    })));
    return error ? { error: "Could not save the music." } : { count: valid.length };
  });
