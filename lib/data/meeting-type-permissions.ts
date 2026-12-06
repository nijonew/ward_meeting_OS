import type { SupabaseClient } from "@supabase/supabase-js";
import type { MeetingTypeSlug } from "@/lib/types";
import type { Feature } from "@/lib/supabase/session-user";
import { meetingFeature } from "@/lib/data/meeting-features";

const ALL_MEETING_TYPE_SLUGS: MeetingTypeSlug[] = [
  "sacrament-meeting",
  "bishopric-meeting",
  "ward-council",
  "youth-council",
];

/**
 * Which meeting types a given logged-in account should see tiles for in
 * "My meetings" -- per the user's own request (2026-09-06): "only show
 * the meetings that apply to the person by nature of their calling."
 * Resolves: auth user -> people row (via people.profile_id, migration
 * `030`) -> callings they currently hold -> meeting_type_members (the
 * same calling-to-meeting-type mapping already used for rotation
 * eligibility, lib/data/rotations.ts) -> meeting types.
 *
 * `features` (optional, 2026-10-04, rewritten for the granular-features
 * model) additionally unions in every meeting type this account holds
 * any of the `<type>_viewing`/`<type>_planning`/`<type>_agenda_items`
 * features for -- a second, independent path to the same kind of
 * access, for an account whose access to a type came from a calling's
 * own feature grant rather than (or in addition to) meeting_type_members.
 * Any one of the three implies inclusion here deliberately: an admin
 * managing a meeting type should see its tile/be allowed to submit for
 * it too, and someone granted only agenda-item access for a type (no
 * viewing/planning at all) still counts as "attends" it for
 * submitAgendaItem/submitAnnouncement's own checks -- without needing
 * every feature granted separately on the same calling. `template`/
 * `notes` are deliberately excluded -- those are sub-permissions once
 * already involved with a type, not signals of attendance on their
 * own. Omitting `features` keeps the old calling-only behavior exactly
 * as it was. Replaces the old role-based "Bishopric sees every type"
 * shortcut every caller used to special-case on top of this function --
 * under granular features there's no single "is admin" flag, so a
 * caller that needs "every type I can plan" should just rely on this
 * list directly, matching every feature actually granted.
 *
 * Returns an empty list for an account with no matched `people` row and
 * no feature-granted type -- callers should treat that as "no tiles,"
 * not an error.
 *
 * This only controls which tile *shows up* for "My meetings" -- for the
 * other callers (submitAgendaItem/submitAnnouncement's own access
 * checks, and /meetings/[id]/archived's real access-control gate), this
 * list IS the actual access boundary, not just a UI convenience.
 *
 * `personId` (optional, 2026-11-14 performance pass) lets a caller that
 * already resolved this via getSessionUser() (`profile.personId`) skip
 * the `people` lookup below entirely -- pass `undefined` (the default)
 * to keep looking it up here as before, a real id to use it directly,
 * or `null` to mean "already confirmed unlinked, don't bother querying."
 */
export async function readVisibleMeetingTypesForUser(
  supabase: SupabaseClient,
  userId: string,
  features?: Set<Feature>,
  personId?: string | null,
): Promise<MeetingTypeSlug[]> {
  const slugs = new Set<MeetingTypeSlug>();

  if (features) {
    for (const type of ALL_MEETING_TYPE_SLUGS) {
      if (
        features.has(meetingFeature(type, "viewing")) ||
        features.has(meetingFeature(type, "planning")) ||
        features.has(meetingFeature(type, "agenda_items"))
      ) {
        slugs.add(type);
      }
    }
  }

  let resolvedPersonId: string | null;
  if (personId !== undefined) {
    resolvedPersonId = personId;
  } else {
    const { data: person, error } = await supabase.from("people").select("id").eq("profile_id", userId).maybeSingle();
    if (error) throw new Error("Could not find your meeting profile.");
    resolvedPersonId = person?.id ?? null;
  }

  if (resolvedPersonId) {
    // Filters through the embedded `callings` relationship rather than a
    // direct column filter on meeting_type_members, mirroring the exact
    // query shape lib/data/rotations.ts already uses successfully for
    // 'standing_attendees' eligibility -- avoids needing to separately
    // confirm meeting_type_members' own FK column name.
    const { data: rows, error } = await supabase
      .from("meeting_type_members")
      .select("meeting_types(slug), callings!inner(current_holder_id, active)")
      .eq("callings.current_holder_id", resolvedPersonId)
      .eq("callings.active", true);
    if (error) throw new Error("Could not load your meeting memberships.");

    for (const row of (rows ?? []) as unknown[]) {
      const r = row as { meeting_types: { slug?: string }[] | { slug?: string } | null };
      const meetingType = Array.isArray(r.meeting_types) ? r.meeting_types[0] : r.meeting_types;
      if (meetingType?.slug) slugs.add(meetingType.slug as MeetingTypeSlug);
    }
  }

  return Array.from(slugs);
}

/**
 * Of the (up to four) meeting types a signed-in account can see a tile
 * for, only the three collaborative ones -- Bishopric Meeting, Ward
 * Council, Youth Council -- represent "attending a meeting" in the
 * sense Meeting Agenda Items cares about.
 *
 * **Bug found and fixed 2026-11-29**: `getVisibleMeetingTypesForUser`
 * checks `sacrament_planning` via the exact same `<type>_viewing OR
 * <type>_planning OR <type>_agenda_items` OR-check it uses for the
 * three real collaborative types -- correct for *that* function's own
 * job (deciding which type gets a tile), but a caller that then
 * treated "the list isn't empty" as "attends a meeting, so also
 * unlock Meeting Agenda Items" was wrong for Sacrament Meeting
 * specifically: it has no agenda-items workflow at all
 * (`sacrament_agenda_items` was removed outright, migration 061), and
 * being able to plan its *program* isn't the same thing as attending a
 * working meeting that produces real ward business. The user's own
 * report at the time: granting only `sacrament_viewing` (since
 * removed outright, migration `113` -- it had no further purpose once
 * the cascade this function fixes was closed) to a test account made
 * "Meeting Agenda Items" appear too, when "I would assume that only
 * the 'Sacrament Meeting' tile would show up."
 *
 * **No longer used for Submit an Announcement, 2026-11-29** -- that
 * was folded in alongside the fix above (the three collaborative
 * types' own `<type>_viewing` already implying the ability to submit
 * an announcement, not just submit an agenda item, matched
 * `getVisibleMeetingTypesForUser`'s own original design rationale at
 * the time), but the user's own later call was narrower: "submitting
 * announcements can be its own permission." `canSubmitAnnouncement`
 * (`getNavSections()`) and `submitAnnouncement`
 * (`app/submit/actions.ts`) now check `announcement_adding` alone,
 * with no fallback to meeting attendance of any kind.
 *
 * Use this instead of a bare `.length > 0` wherever the real question
 * is "does this account attend a collaborative meeting," not "which
 * tiles should show" -- the tile list itself (`getVisibleMeetingTypesForUser`'s
 * own return value) is unaffected by this and still correctly includes
 * Sacrament Meeting.
 */
export function attendsCollaborativeMeeting(visibleTypes: MeetingTypeSlug[]): boolean {
  return visibleTypes.some((t) => t !== "sacrament-meeting");
}
