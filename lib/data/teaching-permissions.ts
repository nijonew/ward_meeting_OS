import type { SupabaseClient } from "@supabase/supabase-js";
import type { Feature } from "@/lib/supabase/session-user";
import { YOUTH_ACTIVITY_GROUPS } from "@/lib/data/youth-activity-constants";

export const TEACHING_CLASS_OPTIONS = YOUTH_ACTIVITY_GROUPS.filter((g) => !g.value.startsWith("Combined"));
export const TEACHING_CLASSES = TEACHING_CLASS_OPTIONS.map((g) => g.value);

/**
 * The two adult organizations with their own Sunday teaching slot --
 * added 2026-11-05 alongside the Teacher/Topic rework, reusing the
 * exact same `teaching_assignments` table and mechanism as the 6 youth
 * classes above. Just two more `class_name` values on one shared table,
 * rendered on their own page (/adult-teaching-planning, side by side)
 * rather than Youth Teaching Planning's per-class hub -- there's no
 * open-ended roster of adult classes the way there is youth classes, so
 * no per-person access-control table is needed for these two; the page
 * itself is gated by the `adult_teaching_planning` feature alone.
 */
export const ADULT_TEACHING_CLASS_OPTIONS = [
  { value: "Elders Quorum", label: "Elders Quorum" },
  { value: "Relief Society", label: "Relief Society" },
];
export const ADULT_TEACHING_CLASSES = ADULT_TEACHING_CLASS_OPTIONS.map((g) => g.value);

/** Every real `teaching_assignments.class_name` value, youth and adult
 *  combined -- the one list Table Admin's raw fallback grid needs so
 *  its Class dropdown covers every row this table can actually hold. */
export const ALL_TEACHING_CLASS_OPTIONS = [...TEACHING_CLASS_OPTIONS, ...ADULT_TEACHING_CLASS_OPTIONS];

/**
 * Which real class(es) each "Teaching Schedules" calling-feature key
 * (migration `104`, 2026-11-14) grants -- the checkbox design the user
 * originally asked for: "all youth, all YW, all YM, specific classes
 * already in the dropdown, relief society, elders quorum, any/all." A
 * calling can hold any combination; `getAccessibleClasses` below
 * unions whichever of these match against every feature the signed-in
 * account's active callings currently grant.
 *
 * **The four "all ..." aggregates dropped, migration `114`,
 * 2026-11-29** -- the user's own reversal: "for youth teaching
 * schedules lets just have the option for each class. no 'all
 * classes', 'all YM', 'all YW', etc. just the names of each class as a
 * feature." Every entry here is now one specific class -- whoever
 * previously held `teaching_schedule_all` for broad access (it also
 * covered the two adult classes, not just youth ones) needs all 8
 * individual features granted directly instead.
 */
export const TEACHING_SCOPE_FEATURES: { key: Feature; classes: readonly string[] }[] = [
  { key: "teaching_schedule_deacons", classes: ["Deacons"] },
  { key: "teaching_schedule_teachers", classes: ["Teachers"] },
  { key: "teaching_schedule_priests", classes: ["Priests"] },
  { key: "teaching_schedule_gatherers_of_light", classes: ["Gatherers of Light"] },
  { key: "teaching_schedule_messengers_of_hope", classes: ["Messengers of Hope"] },
  { key: "teaching_schedule_builders_of_faith", classes: ["Builders of Faith"] },
  { key: "teaching_schedule_elders_quorum", classes: ["Elders Quorum"] },
  { key: "teaching_schedule_relief_society", classes: ["Relief Society"] },
];

/**
 * A 5th Sunday's own default Teacher/Topic -- the standard Church
 * convention of a Bishopric-directed combined lesson on a month's rare
 * extra Sunday, rather than each organization's regular lesson. Shown
 * only as a row's pre-filled default when nothing has been saved for
 * that date yet (see getTeachingAssignmentGrid) -- never written to the
 * database on its own, so it's freely overwritable before anyone saves,
 * per the user's own request, and never silently creates a row nobody
 * asked for.
 */
export async function readTaughtClassesForUser(supabase: SupabaseClient, userId: string, personId?: string | null): Promise<string[]> {

  let resolvedPersonId: string | null;
  if (personId !== undefined) {
    resolvedPersonId = personId;
  } else {
    const { data: person } = await supabase.from("people").select("id").eq("profile_id", userId).maybeSingle();
    resolvedPersonId = person?.id ?? null;
  }
  if (!resolvedPersonId) return [];

  const { data } = await supabase.from("youth_class_teachers").select("class_name").eq("person_id", resolvedPersonId);
  return Array.from(new Set((data ?? []).map((r) => r.class_name as string)));
}

/**
 * The real access-control entry point for both Teaching Planning pages
 * (youth and adult) -- redesigned 2026-11-14 to a genuinely
 * calling-based model, the user's own request: "I want to permit
 * certain callings to enter teaching schedules... all youth, all YW,
 * all YM, specific classes already in the dropdown, relief society,
 * elders quorum, any/all. These should be checkboxes. Teachers will
 * then be plugged in by these people." A calling now grants one or
 * more of the 12 scope features above (migration `104`), assigned via
 * the existing Calling Features checklist (/admin/calling-features,
 * its own new "Teaching Schedules" category) -- no new admin page
 * needed.
 *
 * This replaces the earlier role-based bypass removed 2026-10-04 (when
 * roles were eliminated in favor of granular per-calling features) --
 * that removal left NO way for Bishopric/YW Presidency/anyone else to
 * see more than one class at a time without a tedious per-person,
 * per-class row; this is the real fix for that gap, not a reversal of
 * it.
 *
 * Unions two independent sources, same "two paths to the same access"
 * shape as getVisibleMeetingTypesForUser: (1) every class any
 * currently-held calling's scope features resolve to, and (2) the
 * pre-existing youth_class_teachers table -- left completely
 * untouched, not retired, so a specific person already assigned a
 * specific class there keeps working with zero disruption. It's now a
 * narrower, per-person exception alongside the broader calling-based
 * grants (e.g. a one-off substitute teacher), not the only mechanism.
 *
 * `features` is optional (mirrors getVisibleMeetingTypesForUser's own
 * convention) -- omitting it just skips the calling-based half and
 * falls back to youth_class_teachers alone. `personId` (optional,
 * 2026-11-14 performance pass) is threaded straight through to
 * getTaughtClassesForUser -- see that function's own comment.
 */
export async function readAccessibleClasses(
  supabase: SupabaseClient,
  userId: string,
  features?: Set<Feature>,
  personId?: string | null,
): Promise<string[]> {
  const fromCallings = new Set<string>();
  if (features) {
    for (const scope of TEACHING_SCOPE_FEATURES) {
      if (features.has(scope.key)) {
        for (const className of scope.classes) fromCallings.add(className);
      }
    }
  }
  const fromPersonRows = await readTaughtClassesForUser(supabase, userId, personId);
  return Array.from(new Set([...fromCallings, ...fromPersonRows]));
}
