import { readCallingOptions, readOpenCallingIds, readCallingPlanningRows } from "./calling-planning-read";
import { applyCallingRosterSync } from "./calling-roster-sync";
import type { CallingPlanningRow } from "./calling-planning-shared";
export { DEFAULT_CALLING_STATUSES, DEFAULT_RELEASE_STATUSES, type CallingPlanningRow } from "./calling-planning-shared";
import { readCalling, type CallingDetail } from "./calling-roster";
import { createClient } from "@/lib/supabase/server";
import { getActivePeople } from "@/lib/data/people";
import { type CallingOption, formatCallingOptionLabel } from "@/lib/data/calling-planning-shared";

// Re-exported so every existing server-side caller of this module
// keeps importing CallingOption/formatCallingOptionLabel from the
// same place as before -- see calling-planning-shared.ts's own doc
// comment for why the real definitions moved there.
export type { CallingOption };
export { formatCallingOptionLabel };

export type { CallingDetail };

export async function getCallingDetail(callingId: string): Promise<CallingDetail | null> {
  try {
    return await readCalling(await createClient(), callingId);
  } catch {
    return null;
  }
}

/**
 * Every calling, filled or vacant, active or not -- for the grid's
 * "Calling" dropdown. Deliberately unfiltered (2026-09-08, the user's
 * own report: "the list of potential callings seems to pull only from
 * callings that are already filled... I need to include any and all
 * callings") -- planning a change is exactly the workflow that needs
 * to reach a calling with no current holder, so filtering on
 * `active`/`current_holder_id` here would work directly against the
 * feature's own purpose. Ordered the same way the roster itself is
 * (sort_order), not alphabetically, so it matches whatever order the
 * ward already thinks of callings in.
 *
 * **Also resolves each calling's current holder, 2026-11-14** -- see
 * `formatCallingOptionLabel` above for why.
 *
 * **Also returns the raw `current_holder_id`/`active`, 2026-12-03** --
 * so the Candidates field's own "+ add this calling as a new one to be
 * filled" button (CallingPlanningGridForm) can look up, by id, which
 * calling(s) a given candidate currently holds.
 */
export async function getCallingOptions(): Promise<CallingOption[]> {
  return readCallingOptions(await createClient());
}

/**
 * Which of the given callings currently have an open (not yet
 * announced) `calling_planning` row -- the "a row does not exist
 * already" check behind the "approved" backfill prompt, 2026-12-03
 * (the user's own follow-up to the Candidates field's "+" backfill
 * button: "If the calling status is moved to approved and a row does
 * not exist already (either by manual creation or by the new feature
 * '+' thing) then I want a prompt to the user that offers to create
 * the row"). `announced_meeting_id is null` is the same "still
 * pending, not yet resolved" boundary `getCallableCallingPlanningItems`
 * already uses elsewhere -- a calling whose last backfill cycle
 * already finished (announced, then presumably set apart) doesn't
 * count as "already being tracked" for a brand-new one.
 *
 * Deliberately run server-side rather than checked against whatever
 * rows the browser already has -- `/calling-planning` can be scoped to
 * one calling via `?calling=`, which would make a client-side check
 * blind to every other calling's own rows and wrongly think none of
 * them exist yet.
 */
export async function getOpenCallingPlanningCallingIds(callingIds: string[]): Promise<string[]> {
  return readOpenCallingIds(await createClient(), callingIds);
}

export interface CallableCallingItem {
  /** calling_planning.id -- what Ward Business's pull/un-pull actions
   *  key off (app/meetings/[id]/ward-business-actions.ts). */
  id: string;
  callingId: string;
  callingName: string;
  personId: string;
  personName: string;
  /** calling_status/release_status is already "To Announce in
   *  Sacrament" -- surfaced first, as a ready-made suggestion. */
  ready: boolean;
}

/**
 * Calling Planning rows not yet announced in any meeting, split into
 * "Callings" (a single narrowed-down candidate) and "Releases" (a
 * release person set) -- for Ward Business's inline Calling Planning
 * picker (2026-10-03, the user's own request: "prefilled with items
 * from calling planning that are listed as ready to announce... the
 * ability to call in other items from calling planning even if they
 * aren't marked as ready"). `ready` flags the ones already marked "To
 * Announce in Sacrament" (pushCallingToSacramentMeeting's own
 * threshold) -- everything else is still returned, just not
 * pre-suggested, so an admin can pull one in early if they choose to.
 *
 * A calling_status row with more than one candidate is left out of the
 * Callings list entirely -- same rule pushCallingToSacramentMeeting
 * already enforces: there's no single person yet to announce. A row
 * can appear in both lists at once (e.g. a presidency change with both
 * a new calling and a release pending).
 *
 * **Excludes "Complete," 2026-10-13** (the user's own request: "in the
 * dropdown for callings and releases I want to exclude those that are
 * marked 'complete'"). A row can reach `calling_status`/`release_status
 * === "complete"` without ever going through this exact pull/announce
 * flow (e.g. an admin sets it directly in the grid for a change that's
 * already fully done) -- `announced_meeting_id is null` alone doesn't
 * catch that case, so a long-finished item could otherwise still clutter
 * this picker with nothing meaningful left to announce. Checked per side
 * independently, same as `ready` -- a row complete on one side but still
 * pending on the other (e.g. the release is done but the new calling
 * isn't yet) still appears in whichever list still has something to do.
 */
export async function getCallableCallingPlanningItems(): Promise<{
  callings: CallableCallingItem[];
  releases: CallableCallingItem[];
}> {
  const supabase = await createClient();
  const [{ data: rows }, people] = await Promise.all([
    supabase
      .from("calling_planning")
      .select("id, calling_status, candidate_person_ids, release_person_id, release_status, callings(id, name)")
      .is("announced_meeting_id", null),
    getActivePeople(),
  ]);

  const nameById = new Map(people.map((p) => [p.id, p.name]));
  const callings: CallableCallingItem[] = [];
  const releases: CallableCallingItem[] = [];

  for (const row of (rows ?? []) as unknown[]) {
    const r = row as {
      id: string;
      calling_status: string;
      candidate_person_ids: string[] | null;
      release_person_id: string | null;
      release_status: string;
      callings: { id: string; name: string } | { id: string; name: string }[] | null;
    };
    const calling = Array.isArray(r.callings) ? r.callings[0] : r.callings;
    if (!calling) continue;

    const candidateIds = r.candidate_person_ids ?? [];
    if (candidateIds.length === 1 && r.calling_status !== "complete") {
      const personName = nameById.get(candidateIds[0]);
      if (personName) {
        callings.push({
          id: r.id,
          callingId: calling.id,
          callingName: calling.name,
          personId: candidateIds[0],
          personName,
          ready: r.calling_status === "to_announce",
        });
      }
    }

    if (r.release_person_id && r.release_status !== "complete") {
      const personName = nameById.get(r.release_person_id);
      if (personName) {
        releases.push({
          id: r.id,
          callingId: calling.id,
          callingName: calling.name,
          personId: r.release_person_id,
          personName,
          ready: r.release_status === "to_announce",
        });
      }
    }
  }

  return { callings, releases };
}

/**
 * Keeps the real roster (`callings.current_holder_id`) in step with
 * Calling Planning once a change is far enough along to be real -- the
 * user's own request (2026-10-30): "I would like to have calling
 * planning, people and callings all linked... so that a change to one
 * affects the others," confirmed via follow-up to trigger "when the
 * calling value in calling planning is to record or complete" (assign
 * the one narrowed-down candidate) and "unassign based on the release
 * completion" (clear it back to vacant).
 *
 * Idempotent and state-based, not edge-triggered -- re-applies every
 * time a row's current status qualifies, not just the first time it
 * crosses the threshold, so the roster can't quietly drift out of sync
 * with whatever Calling Planning itself currently says is true. Release
 * is applied before the assign so a presidency change -- a release and
 * a new calling for the SAME calling_id both completing in the same
 * save -- lands on "the new candidate," not "vacant." The release-side
 * clear only ever fires while the roster still shows the person being
 * released (`.eq("current_holder_id", releasePersonId)`), never
 * unconditionally, so a holder someone else already assigned in the
 * meantime can't be silently displaced by stale release data.
 *
 * A calling can have more than one real `callings` row sharing the same
 * name if more than one person genuinely holds that kind of calling at
 * once (this ward's existing "Stake High Councilor (<area>)" pattern)
 * -- this only ever touches the ONE `calling_id` named on this planning
 * row, same single-holder-per-row model as every other write to
 * `current_holder_id` in this app (including /admin/person-callings).
 * Called from both `saveCallingPlanningGrid` (the grid's own per-row
 * save) and `pushCallingToSacramentMeeting` (which can also advance
 * release_status to "complete") -- the one real write site for either
 * status is already each caller's own, so this only ever observes
 * whatever status the caller is about to persist, never decides it.
 */
export async function syncCallingRosterFromPlanning(row: {
  calling_id: string;
  calling_status: string;
  candidate_person_ids: string[];
  release_person_id: string | null;
  release_status: string;
}) {
  return applyCallingRosterSync(await createClient(), row);
}

/**
 * Every calling-planning row, across every calling, one row per
 * potential calling change -- the flat grid the user's own spreadsheet
 * models this on. Pass callingId to scope to just one calling (used by
 * the calling detail page's "changes involving this calling" link).
 */
export async function getAllCallingPlanningRows(callingId?: string): Promise<CallingPlanningRow[]> {
  return readCallingPlanningRows(await createClient(), callingId);
}
