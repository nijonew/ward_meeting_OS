import { createClient } from "@/lib/supabase/server";

/**
 * Building Assignment rotation (migration 117) -- a plain Table Admin
 * grid (see lib/admin/registry.ts's own entries), read here to resolve
 * "this month"/"next month" for the new building_assignment_reminder
 * agenda element.
 *
 * Deliberately a pure function of the calendar, not a stored/advanced
 * pointer like `rotations`/`youth_activity_rotations`' own
 * `next_index` -- there's no monthly "occurrence" generated anywhere
 * to hang an advance-trigger on, so a fixed anchor month + modulo
 * month-counting needs no cron/sweep to stay correct for any month,
 * past or future.
 */
export interface BuildingAssignmentMember {
  id: string;
  group_name: string;
  sort_order: number;
}

export interface BuildingAssignmentReminder {
  thisMonth: string | null;
  nextMonth: string | null;
}

/** "YYYY-MM-DD" -> a single integer month index (year * 12 + month),
 *  so "how many whole months apart" is plain integer subtraction with
 *  no timezone/Date-object involved at all. */
function monthIndex(dateIso: string): number {
  const year = Number(dateIso.slice(0, 4));
  const month = Number(dateIso.slice(5, 7));
  return year * 12 + (month - 1);
}

function resolveMember(
  members: BuildingAssignmentMember[],
  anchorMonthIso: string,
  targetMonthIso: string,
  offsetMonths: number
): string | null {
  if (members.length === 0) return null;
  const diff = monthIndex(targetMonthIso) + offsetMonths - monthIndex(anchorMonthIso);
  const idx = ((diff % members.length) + members.length) % members.length;
  return members[idx].group_name;
}

/** This month's and next month's assignment, relative to a given
 *  meeting's own scheduled date -- not "today," so planning a meeting
 *  ahead of time shows the right months for when it actually happens. */
export async function getBuildingAssignmentReminder(meetingDateIso: string): Promise<BuildingAssignmentReminder> {
  const supabase = await createClient();
  const [{ data: rotationRow }, { data: memberRows }] = await Promise.all([
    supabase.from("building_assignment_rotation").select("anchor_month").limit(1).maybeSingle(),
    supabase.from("building_assignment_rotation_members").select("id, group_name, sort_order").order("sort_order", { ascending: true }),
  ]);

  const anchorMonth = rotationRow?.anchor_month as string | undefined;
  const members = (memberRows ?? []) as BuildingAssignmentMember[];
  if (!anchorMonth || members.length === 0) return { thisMonth: null, nextMonth: null };

  return {
    thisMonth: resolveMember(members, anchorMonth, meetingDateIso, 0),
    nextMonth: resolveMember(members, anchorMonth, meetingDateIso, 1),
  };
}
