import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Permissions -- reworked twice on 2026-10-04. First pass replaced
 * `profiles.role` with ten boolean columns on `callings`
 * (`feature_bishopric`, etc.), but those turned out to just be the old
 * role names renamed, not real decomposed capabilities -- the user's
 * own correction: "I still think features are being defined by role
 * names. I would rather define features by features," followed by a
 * detailed worked example (per-meeting-type viewing/planning/template/
 * agenda-items/notes, Sacrament Meeting's own extras, every standalone
 * tool, and one feature per Table Admin table).
 *
 * This is that second pass: ~56 granular features (the full catalog
 * also lives in the `features` table, migration `060`, purely for
 * display/grouping in the assignment UI -- this union is the real
 * source of truth for what code can check). A person's access is
 * still the union of every feature granted by any *active* calling
 * they currently hold, via the new many-to-many `calling_features`
 * table (migration `060`) -- computed fresh on every request, never
 * cached, same as before.
 *
 * `sacrament_notes`/`sacrament_agenda_items` (the two per-type actions
 * every other meeting type has) were removed again by migration `061`,
 * the user's own call: Sacrament Meeting has no Minutes/Action Items/
 * Council Notes concept (that's a Bishopric Meeting/Ward Council/
 * Youth Council thing) and no agenda-item-submission workflow either
 * (Submit an Agenda Item already excludes Sacrament Meeting from its
 * own dropdown) -- both were speculative, never actually wired to
 * anything real for this meeting type.
 *
 * `sacrament_viewing` removed the same way, migration `113`, 2026-11-29
 * -- the user's own beta-testing audit found it only ever did one
 * thing (unlock a redundant "Sacrament Meeting" tile under "My
 * meetings"), and every real way to actually see the program already
 * has its own, better-scoped feature: an admin's own
 * `sacrament_planning`/`sacrament_conducting`, `sacrament_program_view`
 * for an early-access preview, or no feature at all once it's public.
 * Unlike the three Bishopric Meeting/Ward Council/Youth Council
 * `<type>_viewing` features (kept -- the user's own words: "for other
 * meetings it is the alternative to someone who can plan, so it needs
 * to stay"), Sacrament Meeting has no non-admin calling-based viewer
 * for `<type>_viewing` to be the alternative *to* -- its one real
 * non-admin surface, the public program, needs no feature at all.
 * `meetingFeature("sacrament-meeting", "viewing")` (lib/data/meeting-features.ts)
 * still constructs the literal string via a cast, same as it already
 * did for the removed `sacrament_notes`/`sacrament_agenda_items` --
 * nothing can ever hold that key again, so every existing check
 * against it (getVisibleMeetingTypesForUser's own loop) simply never
 * matches for Sacrament Meeting's own `viewing` slot now, same already-
 * established, no-further-code-change precedent as those two.
 */
export type Feature =
  // Sacrament Meeting
  | "sacrament_planning"
  | "sacrament_template"
  | "sacrament_music"
  | "sacrament_conducting"
  | "sacrament_rabnm"
  | "sacrament_program_view"
  // Bishopric Meeting
  | "bishopric_meeting_viewing"
  | "bishopric_meeting_planning"
  | "bishopric_meeting_template"
  | "bishopric_meeting_agenda_items"
  | "bishopric_meeting_notes"
  // Ward Council
  | "ward_council_viewing"
  | "ward_council_planning"
  | "ward_council_template"
  | "ward_council_agenda_items"
  | "ward_council_notes"
  // Youth Council
  | "youth_council_viewing"
  | "youth_council_planning"
  | "youth_council_template"
  | "youth_council_agenda_items"
  | "youth_council_notes"
  // Standalone tools
  | "announcement_adding"
  | "announcement_management"
  | "calling_planning"
  // Teaching Schedules -- replaces the old blanket
  // youth_teaching_planning/adult_teaching_planning features (migration
  // `104`, 2026-11-14): a calling now grants one or more specific
  // scopes directly, checkbox-style, via /admin/calling-features. See
  // TEACHING_SCOPE_FEATURES (lib/data/teaching-assignments.ts) for how
  // each key maps to real class names.
  //
  // `teaching_schedule_all`/`_all_youth`/`_all_ym`/`_all_yw` removed
  // outright, migration `114`, 2026-11-29 -- the user's own words: "for
  // youth teaching schedules lets just have the option for each class.
  // no 'all classes', 'all YM', 'all YW', etc. just the names of each
  // class as a feature." Note `teaching_schedule_all` also granted the
  // two adult classes (Elders Quorum/Relief Society), not just youth
  // ones -- someone who previously held it for broad access now needs
  // all 8 individual class features granted directly instead of one
  // checkbox.
  | "teaching_schedule_deacons"
  | "teaching_schedule_teachers"
  | "teaching_schedule_priests"
  | "teaching_schedule_gatherers_of_light"
  | "teaching_schedule_messengers_of_hope"
  | "teaching_schedule_builders_of_faith"
  | "teaching_schedule_elders_quorum"
  | "teaching_schedule_relief_society"
  | "youth_activity_planning"
  | "ward_event_planning"
  | "meeting_schedule"
  | "meeting_cancellations"
  | "rotations"
  | "speaker_prayer_history"
  | "callings_roster"
  | "verify_logins"
  | "meeting_templates_admin"
  | "meeting_reminder_email"
  | "merge_people"
  // Table Admin, one per table
  | "table_admin_ward_settings"
  | "table_admin_admin_select_options"
  | "table_admin_hymnal_songs"
  | "table_admin_agenda_items"
  | "table_admin_announcements"
  | "table_admin_bishopric_assignments"
  | "table_admin_callings"
  | "table_admin_council_notes"
  | "table_admin_meeting_action_items"
  | "table_admin_meeting_element_notes"
  | "table_admin_meetings"
  | "table_admin_people"
  | "table_admin_sacrament_assignments"
  | "table_admin_sacrament_music"
  | "table_admin_sacrament_planning"
  | "table_admin_sacrament_rabnm"
  | "table_admin_sacrament_rabnm_planning"
  | "table_admin_sacrament_speakers_adults"
  | "table_admin_sacrament_speakers_youth"
  | "table_admin_ward_events"
  | "table_admin_youth_activities"
  | "table_admin_youth_class_teachers"
  | "table_admin_feedback"
  | "table_admin_speaker_prayer_history_import"
  | "table_admin_teaching_assignments"
  | "table_admin_building_assignment_rotation"
  | "table_admin_reminders";

export interface SessionProfile {
  features: Set<Feature>;
  /** True once a `people` row links to this login (`profile_id` set).
   *  "Needs verification" (the Verify Logins queue/banner) means the
   *  opposite of this, not "features is empty" -- an ordinary verified
   *  member with no feature-granting calling has an empty `features`
   *  set too, and that's a completely normal, expected state. */
  isLinked: boolean;
  display_name: string | null;
  email: string | null;
  /** The linked `people` row's id, already resolved here -- lets a
   *  caller that would otherwise re-query `people` by `profile_id` a
   *  second or third time in the same request
   *  (getVisibleMeetingTypesForUser, getAccessibleClasses) skip that
   *  query entirely by passing this straight through
   *  (2026-11-14 pre-launch performance pass). `null` means genuinely
   *  unlinked, not "not resolved yet." */
  personId: string | null;
}

/** `profile?.features.has("sacrament_planning")` reads fine inline,
 *  but the negated form every gate actually needs is easiest as its
 *  own helper -- `hasFeature` handles a null profile safely either
 *  way. */
export function hasFeature(profile: SessionProfile | null, feature: Feature): boolean {
  return profile?.features.has(feature) ?? false;
}

/** True if the profile has at least one of the given features --
 *  shorthand for the common "any of these features" gate (e.g. a
 *  meeting type's viewing OR planning feature). */
export function hasAnyFeature(profile: SessionProfile | null, features: Feature[]): boolean {
  return features.some((f) => hasFeature(profile, f));
}

/**
 * Per-request memoization only -- never cached across requests, same
 * as the "computed fresh on every request" rule above. TanStack Start
 * keeps one `StartEvent` object alive for the whole lifetime of a
 * single incoming request (every route loader and server function
 * invoked while handling that one request runs inside the same
 * AsyncLocalStorage-scoped async context) and discards it once that
 * request finishes, so keying a WeakMap on that object gives exactly
 * "once per request, never across requests" with no extra lifecycle
 * code of our own to manage -- the entry is simply unreachable (and
 * GC-eligible) the moment the request ends.
 *
 * Found necessary 2026-12-10, chasing a `test:start` CI failure that
 * had been silently failing on every single commit in this project's
 * history: the root layout's own session check and a page's own data
 * function (e.g. the home page) each independently call
 * `readSessionUser`, which previously had no caching at all -- one
 * incoming request for a signed-in page meant two separate
 * `profiles`/`people` round trips for the identical answer. `Symbol.for`
 * (not a private module-local symbol) reaches the exact same global
 * registry TanStack Start's own request/response helpers
 * (`setResponseHeader` etc.) already use internally to track the
 * current request -- there's no public API for attaching arbitrary
 * per-request data, so this piggybacks on the one well-known key the
 * framework itself guarantees is shared across every copy of its own
 * package in the dependency tree. Falls back to no caching at all
 * (never stale, just not deduped) if that global storage isn't found
 * for any reason -- e.g. a call from outside a real request context,
 * such as this app's own offline smoke tests.
 */
const START_EVENT_STORAGE = Symbol.for("tanstack-start:event-storage");
const sessionUserByRequest = new WeakMap<object, Promise<SessionUserResult>>();

function currentStartEvent(): object | null {
  const storage = (globalThis as Record<symbol, { getStore?: () => unknown } | undefined>)[START_EVENT_STORAGE];
  const store = storage?.getStore?.();
  return store && typeof store === "object" ? store : null;
}

type SessionUserResult = Awaited<ReturnType<typeof computeSessionUser>>;

export function readSessionUser(supabase: SupabaseClient): Promise<SessionUserResult> {
  const event = currentStartEvent();
  if (!event) return computeSessionUser(supabase);

  const cached = sessionUserByRequest.get(event);
  if (cached) return cached;

  const result = computeSessionUser(supabase);
  sessionUserByRequest.set(event, result);
  return result;
}

async function computeSessionUser(supabase: SupabaseClient) {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { user: null, profile: null as SessionProfile | null };
  }

  // Two waves, not three (2026-12-02). This used to be: auth, then
  // profiles+people, then a separate callings query that needed
  // person.id from the wave before it. Since this function runs on
  // essentially every page in the app, that third sequential round trip
  // was pure latency on every single navigation -- it measured 411-695ms
  // total while chasing /admin/people's slow render.
  //
  // The callings lookup is now embedded in the people query (PostgREST
  // resolves it through callings.current_holder_id -> people.id), so it
  // no longer has to wait for person.id to come back first. `auth.getUser()`
  // above deliberately stays its own wave: it is what actually validates
  // the JWT against the auth server, and getSession() -- which would read
  // the cookie with no verification -- is not a safe substitute.
  const [{ data: profileRow }, personResult] = await Promise.all([
    supabase.from("profiles").select("display_name, email").eq("id", user.id).maybeSingle(),
    supabase
      .from("people")
      .select("id, name, callings(active, calling_features(feature_key))")
      .eq("profile_id", user.id)
      .maybeSingle(),
  ]);

  // Surfaced rather than swallowed, on purpose. A failure here silently
  // produces an EMPTY feature set, which looks exactly like "this account
  // holds no features" and would strip every account's access at once --
  // the same shape as the 2026-10-04 incident where migration 058 ran
  // ahead of its code deploy and nobody could get in. If this ever fires,
  // it needs to be loud in the logs.
  if (personResult.error) {
    console.error("getSessionUser: people+callings query failed:", personResult.error.message);
  }

  type CallingRow = {
    active: boolean | null;
    calling_features: { feature_key: Feature }[] | { feature_key: Feature } | null;
  };
  const person = personResult.data as
    | { id: string; name: string | null; callings?: CallingRow[] | CallingRow | null }
    | null;

  const features = new Set<Feature>();
  // `active` is filtered here rather than in the query: narrowing an
  // embedded resource server-side needs PostgREST's own !inner/embedded-
  // filter syntax, and an inactive calling is a couple of rows at most.
  // Same result as the old `.eq("active", true)`.
  const callingRows = Array.isArray(person?.callings)
    ? person.callings
    : person?.callings
      ? [person.callings]
      : [];
  for (const row of callingRows) {
    if (!row.active) continue;
    const entries = Array.isArray(row.calling_features)
      ? row.calling_features
      : row.calling_features
        ? [row.calling_features]
        : [];
    for (const entry of entries) features.add(entry.feature_key);
  }

  // `profiles.display_name` has no producer anywhere in this app --
  // nothing ever writes it at signup or afterward, so it's always been
  // null by construction, with every reader silently falling back to
  // the account's email instead (found 2026-10-11 via a feedback-widget
  // test submission showing an email where a name belonged -- the same
  // symptom the user had already hit once on announcement submissions
  // and worked around by dropping the field there rather than fixing
  // it). The real source of truth for a signed-in account's human name
  // is the `people` row it's linked to, once an admin has made that
  // link via Verify Logins -- prefer that over the dead `profiles`
  // column here, in the one place every caller already reads through.
  const profile: SessionProfile = {
    features,
    isLinked: Boolean(person),
    display_name: person?.name ?? (profileRow?.display_name as string | null) ?? null,
    email: (profileRow?.email as string | null) ?? null,
    personId: person?.id ?? null,
  };
  return { user, profile };
}
