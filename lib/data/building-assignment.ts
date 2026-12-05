import { createClient } from "@/lib/supabase/server";
import { resolveByMonth } from "@/lib/data/month-rotation";

/**
 * Building Assignment rotation (migration 117) -- a plain Table Admin
 * grid (see lib/admin/registry.ts's own entries), read here to resolve
 * "this month"/"next month" for the new building_assignment_reminder
 * agenda element.
 *
 * Deliberately a pure function of the calendar, not a stored/advanced
 * pointer -- see lib/data/month-rotation.ts's own doc comment for why.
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
  const groupNames = members.map((m) => m.group_name);
  if (!anchorMonth || groupNames.length === 0) return { thisMonth: null, nextMonth: null };

  return {
    thisMonth: resolveByMonth(groupNames, anchorMonth, meetingDateIso, 0),
    nextMonth: resolveByMonth(groupNames, anchorMonth, meetingDateIso, 1),
  };
}
