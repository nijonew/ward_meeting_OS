import { readSacramentPlanningData } from "./sacrament-planning-read";
import { createClient } from "@/lib/supabase/server";

// NOTE: no generated Database types are wired up yet, so relation joins
// below are handled with light `any` casts rather than strict typing.
// A follow-up with `supabase gen types typescript` would clean this up.

export interface PlanningInfo {
  special_format: string;
  ward_business: string | null;
  /** Repurposed 2026-09-09: now holds who's announcing stake business
   *  (a short name), not the business content itself -- see
   *  has_stake_business, the actual yes/no toggle. */
  stake_business: string | null;
  has_stake_business: boolean;
  recognitions: string | null;
  hidden_notes: string | null;
  /** The admin's own "this is done, print/publish it" signal
   *  (2026-10-04) -- gates Communications Specialist's early preview
   *  of the public program (see /meetings/[id]/public/page.tsx); never
   *  affects the "day of the meeting" public cutoff everyone else
   *  still gets regardless of this flag. */
  ready_for_public: boolean;
}

export interface AssignmentRow {
  role: string;
  assigned_to_id: string | null;
}

export interface SpeakerRow {
  slot: string;
  speaker_id: string | null;
  guest_speaker_name: string | null;
  topic: string | null;
  duration: string | null;
  confirmed: boolean;
}

export interface MusicRow {
  id: string;
  type: string;
  slot: string | null;
  hymn_number: string | null;
  piece_name: string | null;
  individual_name: string | null;
  group_name: string | null;
  accompanist_id: string | null;
  accompanist_name: string | null;
  status: string;
}

export interface RabnmRow {
  id: string;
  type: string;
  calling_name: string | null;
  detail: string | null;
  event_date: string | null;
  /** Each attached person's id alongside their name (2026-10-31,
   *  widened from a bare `string[]` of names) -- Conducting's own
   *  pronoun resolution (New Members/Baptisms/single Callings/
   *  Releases) needs the id to look up `people.gender`; every other
   *  reader just needs `.map((p) => p.name)`. */
  people: { id: string; name: string }[];
  /** Migration 093 -- Baby Blessing only, carried through from the
   *  planning pool's own `baby_name` (migration 085) for Conducting's
   *  "family name" derivation. */
  baby_name: string | null;
  /** Set only for a row created through the Calling Planning pull
   *  mechanism (migration 055, Ward Business rework 2026-10-03) --
   *  lets Ward Business tell "this came from Calling Planning, Remove
   *  should reverse it there too" apart from a manually-added "Other"
   *  item, which has no such link. */
  calling_planning_id: string | null;
  /** Set only for a row created through the RABNM planning-pool pull
   *  mechanism (migration 082) -- the same role calling_planning_id
   *  plays, for Recognitions/Advancements/Baptisms/New Members/Baby
   *  Blessings instead of Callings/Releases. */
  rabnm_planning_id: string | null;
}

export interface SacramentPlanningData {
  planning: PlanningInfo | null;
  assignments: AssignmentRow[];
  speakersAdults: SpeakerRow[];
  speakersYouth: SpeakerRow[];
  music: MusicRow[];
  rabnm: RabnmRow[];
}


export async function getSacramentPlanningData(meetingId: string): Promise<SacramentPlanningData> {
  return readSacramentPlanningData(await createClient(), meetingId);
}
