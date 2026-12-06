import type { MeetingTypeSlug } from "@/lib/types";

/**
 * Bishop -> Bishopric First Counselor -> Bishopric Second Counselor, in
 * that fixed order, cycling every 3 calendar months regardless of how
 * many Sacrament Meetings fall in between: January/April/July/October
 * are the Bishop's, February/May/August/November the 1st Counselor's,
 * March/June/September/December the 2nd Counselor's. This is fixed by
 * calling name rather than driven by the generic rotations table, since
 * that engine advances once per meeting *created* (weekly, for Sacrament
 * Meeting) and has no concept of "hold for the whole month."
 */
export const CONDUCTING_CALLING_ORDER = ["Bishop", "Bishopric First Counselor", "Bishopric Second Counselor"];

/** Presiding's own eligible list (2026-09-09, the user's own request:
 *  "default presiding to the bishop, but allow for members of the
 *  bishopric/stake presidency to be in the dropdown") -- broader than
 *  Conducting's, since a visiting stake presidency member can preside
 *  even though they'd never be in the Conducting rotation. Matched
 *  against `callings.name` exactly (see computeEligiblePersonIds's
 *  "calling_names" source below) -- corrected 2026-09-10 after the
 *  first guess ("Stake President First/Second Counselor") didn't match
 *  this ward's actual roster naming ("Stake Presidency First/Second
 *  Counselor," confirmed directly with the user). If these callings
 *  aren't in the roster at all yet, they still won't appear here
 *  regardless of the name matching -- add them via /callings first. */
export const STAKE_PRESIDENCY_CALLING_NAMES = [
  "Stake President",
  "Stake Presidency First Counselor",
  "Stake Presidency Second Counselor",
];

/** Visiting Authorities' own eligible list (2026-10-03, the user's own
 *  request: "a dropdown that includes those in Stake Presidency
 *  callings (President and Counselors) and any in High Council
 *  callings"). Stake Presidency stays an EXACT match (one calling,
 *  one row) -- see STAKE_PRESIDENCY_CALLING_NAMES above. */
export const VISITING_AUTHORITY_CALLING_NAMES = STAKE_PRESIDENCY_CALLING_NAMES;

/** High Council members are matched by PREFIX, not exact name --
 *  corrected 2026-10-03 after the first guess (plain "High Council")
 *  came back empty: the user's own words, "the calling is called Stake
 *  High Councilor and then there are parenthesis. any calling with
 *  Stake High Councilor should be included." This ward records one
 *  row per seat ("Stake High Councilor (<area>)"), so there's no
 *  single exact string that covers all of them -- same underlying
 *  gotcha as STAKE_PRESIDENCY_CALLING_NAMES's own naming mismatch
 *  above, just a prefix this time instead of a different literal
 *  string. See computeEligiblePersonIdsForFixedCalling below -- this
 *  prefix matching is deliberately scoped to just this fixed list, not
 *  folded into computeEligiblePersonIds' general calling_names source,
 *  so an admin-configured rotation's own eligibility_calling_names
 *  (typed names, elsewhere in this app) stays exact-match-only and
 *  can't be silently widened by a coincidental prefix. */
export const VISITING_AUTHORITY_CALLING_NAME_PREFIXES = ["Stake High Councilor"];

/**
 * The calling-restricted eligible-people list for one person_role agenda
 * element -- the general-purpose version of what eligiblePeopleByColumn
 * (below) already does per /rotations column, reused 2026-09-09 for the
 * meeting planning agenda grid's own dropdowns (the user's own words:
 * "all dropdowns should follow the rules for the field by calling rather
 * than have all people in the dropdown"). Presiding/Conducting are
 * fixed-by-calling rather than rotation-table-driven (see
 * applyFixedSacramentRoles) so they're resolved directly from the same
 * calling names that function itself reads, same as
 * eligiblePeopleByColumn's own Conducting special-case; every other
 * element key is resolved from its real `rotations` row, if one exists.
 *
 * Returns null -- not an empty array -- when no calling-based rule is
 * configured for this element at all (no matching `rotations` row, or
 * one explicitly set to "manual"), so callers can fall back to showing
 * every active person rather than an empty dropdown. An empty ARRAY
 * (as opposed to null) means a rule IS configured but nobody currently
 * holds the relevant calling -- surfaced as-is, not silently widened,
 * matching the applied-assignment grid's own "No one eligible" handling.
 */
/** The three elements resolved directly from a fixed calling-name list
 *  rather than a real `rotations` row -- Presiding/Conducting (see
 *  applyFixedSacramentRoles) plus Visiting Authorities (2026-10-03,
 *  never rotation-driven at all, just a standing pool of who's allowed
 *  to be picked). Returns null for anything else, so callers fall
 *  through to the real `rotations` table lookup. `prefixes` is only
 *  ever non-empty for Visiting Authorities' High Council seats -- see
 *  VISITING_AUTHORITY_CALLING_NAME_PREFIXES. */
export function fixedCallingNamesForKey(
  meetingTypeSlug: MeetingTypeSlug,
  elementKey: string
): { exact: string[]; prefixes: string[] } | null {
  if (meetingTypeSlug !== "sacrament-meeting") return null;
  if (elementKey === "presiding") return { exact: [...CONDUCTING_CALLING_ORDER, ...STAKE_PRESIDENCY_CALLING_NAMES], prefixes: [] };
  if (elementKey === "conducting") return { exact: CONDUCTING_CALLING_ORDER, prefixes: [] };
  if (elementKey === "visiting_authorities") {
    return { exact: VISITING_AUTHORITY_CALLING_NAMES, prefixes: VISITING_AUTHORITY_CALLING_NAME_PREFIXES };
  }
  return null;
}
