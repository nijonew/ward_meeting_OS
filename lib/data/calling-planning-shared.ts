/**
 * Pure types/helpers with no `createClient` import -- split out of
 * `calling-planning.ts` 2026-11-14, same reason as
 * `sacrament-program-shared.ts`/`rotations-shared.ts` before it:
 * `CallingPlanningGridForm.tsx` (a Client Component) needs
 * `formatCallingOptionLabel` as a real value import, and importing a
 * real value from a module that also imports `@/lib/supabase/server`
 * (which itself imports `next/headers`, a server-only API) drags that
 * whole dependency into the client bundle and breaks the build --
 * confirmed directly, this is not a hypothetical. `calling-planning.ts`
 * re-exports both of these for its own (server-only) callers, so
 * nothing there needed to change its own imports.
 */

export interface CallingOption {
  id: string;
  name: string;
  title_prefix: string | null;
  /** Added 2026-11-14 for the Calling dropdown's own richer label --
   *  see formatCallingOptionLabel below. Null means currently vacant. */
  current_holder_name: string | null;
  /** Added 2026-12-03 so a candidate's own currently-held calling(s)
   *  can be looked up directly by id -- see CallingPlanningGridForm's
   *  own comment on the Candidates field's "+ add this calling as a
   *  new one to be filled" button. Null means currently vacant. */
  current_holder_id: string | null;
  /** Same addition, same reason -- a backfill suggestion is only
   *  offered for a calling that's still a real, active one. */
  active: boolean;
}

/**
 * "(Calling) - (current holder, or N/A)" -- the Calling dropdown's own
 * display label, 2026-11-14 (the user's own request: "I would like to
 * have the dropdown for entering a new calling into the calling
 * planning table to include... '(calling title) - (person currently
 * in calling or N/A)' rather than just the title"). A separate
 * function from `CallingOption.name` itself -- the grid's own
 * "Calling" column (sort/filter/the committed cell text) still shows
 * and compares on the plain title alone, unaffected; this is purely
 * what the picker's own option list shows while choosing.
 */
export function formatCallingOptionLabel(c: CallingOption): string {
  return `${c.name} - ${c.current_holder_name ?? "N/A"}`;
}

/** Fallback options if admin_select_options has no rows yet for these
 *  fields -- see lib/data/select-options.ts. Also what migration
 *  066_calling_planning_status_vocabulary.sql replaces the table's own
 *  rows with, so switching over to the DB-backed list is a no-op until
 *  someone actually edits it.
 *
 *  **Redesigned 2026-10-10**, the user's own ordered list, replacing
 *  the original 022-seeded vocabulary entirely -- "Needed, In review,
 *  Approved, Interview Set, Accepted, Declined, To be Announced, To
 *  Record, Complete, For Stake, Future, Hold" /
 *  "Previously Vacant, To be released, interview set, release
 *  extended, to be announced, Complete". `discussing` keeps its old
 *  value key (now labeled "In Review") and `to_announce`/`to_record`/
 *  `complete`/`future`/`declined`/`previously_vacant` keep theirs too
 *  -- those five are the ones real application code branches on by
 *  value (see app/calling-planning/actions.ts and
 *  app/meetings/[id]/ward-business-actions.ts), so reusing the same
 *  keys means every existing row and every piece of app logic that
 *  reads/writes them keeps working without a data migration of its
 *  own. Genuinely new stages (Needed, Approved, Interview Set,
 *  Accepted, For Stake, Hold, To be Released, Release Extended) get
 *  brand new value keys. "To Be Set Apart" is dropped entirely -- it
 *  has no equivalent in the new vocabulary; see the same two action
 *  files' comments for how the auto-advance logic that used to target
 *  it was adjusted. */
export const DEFAULT_CALLING_STATUSES = [
  { value: "needed", label: "Needed" },
  { value: "discussing", label: "In Review" },
  { value: "approved", label: "Approved" },
  { value: "interview_set", label: "Interview Set" },
  { value: "accepted", label: "Accepted" },
  { value: "declined", label: "Declined" },
  { value: "to_announce", label: "To be Announced" },
  { value: "to_record", label: "To Record" },
  { value: "complete", label: "Complete" },
  { value: "for_stake", label: "For Stake" },
  { value: "future", label: "Future" },
  { value: "hold", label: "Hold" },
];

export const DEFAULT_RELEASE_STATUSES = [
  { value: "previously_vacant", label: "Previously Vacant" },
  { value: "to_be_released", label: "To be Released" },
  { value: "interview_set", label: "Interview Set" },
  { value: "release_extended", label: "Release Extended" },
  { value: "to_announce", label: "To be Announced" },
  { value: "complete", label: "Complete" },
];

export interface CallingPlanningRow {
  id: string;
  calling_id: string;
  calling_name: string;
  calling_title_prefix: string | null;
  date_initiated: string | null;
  /** Who's under consideration -- multi-select, real people (migration
   *  044 replaced the free-text Candidates field and the single-select
   *  Selected Person with this one multi-valued column). Once narrowed
   *  to exactly one, that's who the Sacrament Meeting push treats as
   *  decided -- see pushCallingToSacramentMeeting. */
  candidate_person_ids: string[];
  calling_status: string;
  date_set_apart: string | null;
  release_person_id: string | null;
  release_status: string;
  notes: string | null;
  announced_meeting_id: string | null;
  created_at: string;
}
