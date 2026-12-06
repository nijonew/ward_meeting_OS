import { unstable_cache } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createCacheableClient } from "@/lib/supabase/cacheable-client";
import { getMeetingById } from "@/lib/data/meetings";
import { getSacramentProgramItems } from "@/lib/data/sacrament-program";
import { getTitlePrefixesForAssignments } from "@/lib/data/person-display";
import { getHymnalIndex } from "@/lib/data/hymnal";
import { assembleView, fetchRawSacramentData, type RawSacramentData, type PublicSacramentView } from "./public-program-data";

export type { PublicOrderItem, PublicSacramentView } from "./public-program-data";

/** Plain-object shape `RawSacramentData` is serialized to across the
 *  `unstable_cache` boundary -- a `Map` doesn't survive
 *  JSON (de)serialization, so the cached fetcher below returns this
 *  instead and `toRawSacramentData` reconstructs the real Maps
 *  immediately after, so every line of `assembleView` can stay
 *  completely unaware the data might have come from a cache. */
interface SerializableRawSacramentData {
  specialFormat: string;
  assignments: RawSacramentData["assignments"];
  adults: RawSacramentData["adults"];
  youth: RawSacramentData["adults"];
  music: RawSacramentData["music"];
  rabnm: RawSacramentData["rabnm"];
  rabnmPeopleByRabnmId: Record<string, string[]>;
  nameById: Record<string, string>;
}

function toRawSacramentData(s: SerializableRawSacramentData): RawSacramentData {
  return {
    specialFormat: s.specialFormat,
    assignments: s.assignments,
    adults: s.adults,
    youth: s.youth,
    music: s.music,
    rabnm: s.rabnm,
    rabnmPeopleByRabnmId: new Map(Object.entries(s.rabnmPeopleByRabnmId)),
    nameById: new Map(Object.entries(s.nameById)),
  };
}

const CACHE_SECONDS = 20;

/**
 * The cached counterpart to `fetchRawSacramentData` above -- 2026-11-14,
 * a pinch-point audit before the app's own first real multi-user
 * rollout found this page (the single most-opened one in the app,
 * every Sunday, by the whole congregation at once) doing ~12
 * independent Supabase round trips with nothing shared between
 * concurrent viewers, unlike the small reference tables
 * (`hymnal_songs`, `ward_settings`, etc.) that already got a 5-minute
 * cross-request cache in the prior performance pass.
 *
 * A real `unstable_cache`, not just a shorter revalidate window on an
 * existing one -- this content changes far more often than those
 * reference tables (an admin can edit the program up to and during
 * the meeting itself, per the Vision workflow's own "updates in real
 * time... no separate publish step" rule), so a 20-second window was
 * chosen deliberately short: imperceptible as staleness in practice
 * (nobody is watching their own program auto-refresh second by
 * second), while still collapsing an entire burst of the whole
 * congregation opening the page within the same couple of minutes
 * down to roughly one real fetch instead of one per viewer.
 *
 * **Deliberately NOT used for a `sacrament_planning` holder's own
 * preview** (see `getPublicSacramentView` below) -- this uses a plain
 * anon-key client, which is correct for every genuinely public viewer
 * since the explicit `.eq("confirmed", true)`/`.eq("status",
 * "published")` filters above already narrow every query down to
 * exactly what an anonymous reader is allowed to see regardless of
 * which key fetched it. The one real exception: `sacrament_assignments`/
 * `sacrament_program_items`'s own anon-facing RLS policies (migration
 * 075) additionally require the meeting's own stage to not be
 * `archived` -- true for every meeting this cached path is ever
 * actually reached for (the page itself already blocks a non-admin
 * from reaching an archived meeting before calling this at all), but
 * NOT true for a Bishopric member previewing an already-archived
 * Sacrament Meeting, which this app's own Vision workflow explicitly
 * allows ("Bishopric keeps unconditional any-stage/any-date preview").
 * Routing that case through the anon-key client would silently return
 * empty results for an archived meeting instead of the real content --
 * a real regression, avoided entirely by keeping that one path fully
 * live and untouched.
 */
const fetchRawSacramentDataCached = unstable_cache(
  async (meetingId: string): Promise<SerializableRawSacramentData> => {
    const supabase = createCacheableClient();
    const raw = await fetchRawSacramentData(meetingId, supabase);
    return {
      specialFormat: raw.specialFormat,
      assignments: raw.assignments,
      adults: raw.adults,
      youth: raw.youth,
      music: raw.music,
      rabnm: raw.rabnm,
      rabnmPeopleByRabnmId: Object.fromEntries(raw.rabnmPeopleByRabnmId),
      nameById: Object.fromEntries(raw.nameById),
    };
  },
  ["public-sacrament-raw-data"],
  { revalidate: CACHE_SECONDS }
);

/** `getTitlePrefixesForAssignments` depends on `raw.assignments`, so
 *  it can't join the first wave of fetches -- same two-wave shape this
 *  file has always had, shared by both entry points below. */
async function resolveTitlePrefixes(raw: RawSacramentData): Promise<Map<string, string>> {
  const titlePairs = raw.assignments
    .filter((a) => a.assigned_to_id)
    .map((a) => ({ elementKey: a.role, personId: a.assigned_to_id as string }));
  // sacramentOnly: true -- see the matching note in
  // lib/data/conducting.ts's own call site.
  return getTitlePrefixesForAssignments("sacrament-meeting", titlePairs, true);
}

/**
 * Always live, never cached -- for a `sacrament_planning` holder's own
 * preview (any stage, any date, including an already-archived
 * meeting), unchanged in every respect from how this file always
 * worked before 2026-11-14. See `getPublicSacramentViewCached` below
 * for the genuinely public path, and that function's own doc comment
 * for exactly why the two are kept separate.
 */
export async function getPublicSacramentView(meetingId: string): Promise<PublicSacramentView | null> {
  const supabase = await createClient();
  // getMeetingById doesn't need anything the wave below fetches (and
  // vice versa), so it runs concurrently with it instead of blocking
  // it first (2026-10-31, chasing the user's own "this app is
  // extremely slow" report).
  const meetingPromise = getMeetingById(meetingId);

  const [raw, programItems, hymnalIndex] = await Promise.all([
    fetchRawSacramentData(meetingId, supabase),
    getSacramentProgramItems(meetingId),
    getHymnalIndex(),
  ]);

  const meeting = await meetingPromise;
  if (!meeting) return null;

  const titlePrefixByKey = await resolveTitlePrefixes(raw);
  return assembleView(meeting, raw, programItems, hymnalIndex, titlePrefixByKey);
}

/**
 * The cached path -- for every viewer WITHOUT `sacrament_planning`
 * (the entire congregation, on a normal Sunday, which is the actual
 * concurrency concern this exists for). `app/meetings/[id]/public/page.tsx`
 * is the only caller, and it already resolves `sacrament_planning`
 * before deciding which of these two functions to call.
 */
export async function getPublicSacramentViewCached(meetingId: string): Promise<PublicSacramentView | null> {
  const meetingPromise = getMeetingById(meetingId);

  const [rawSerialized, programItems, hymnalIndex] = await Promise.all([
    fetchRawSacramentDataCached(meetingId),
    getSacramentProgramItems(meetingId),
    getHymnalIndex(),
  ]);
  const raw = toRawSacramentData(rawSerialized);

  const meeting = await meetingPromise;
  if (!meeting) return null;

  const titlePrefixByKey = await resolveTitlePrefixes(raw);
  return assembleView(meeting, raw, programItems, hymnalIndex, titlePrefixByKey);
}
