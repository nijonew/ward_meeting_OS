import type { SupabaseClient } from "@supabase/supabase-js";
import { readEligiblePeopleByElementKey } from "@/lib/data/agenda-eligibility-read";
import { buildAgendaRows, type AgendaRowInputs } from "@/lib/data/agenda-rows";
import { readElementNotes } from "@/lib/data/meeting-element-notes-read";
import { readPlannedElements, readRoleAssignments, readTemplateElements } from "@/lib/data/meeting-elements-read";
import type { PersonOption } from "@/lib/data/people";
import { readAnnouncementsByPlannedElement, readPullableAnnouncements } from "@/lib/data/sacrament-announcements-read";
import type { SacramentPlanningData } from "@/lib/data/sacrament-planning";
import { readVisitingAuthorities } from "@/lib/data/visiting-authorities-read";

export async function readSacramentAgenda(
  supabase: SupabaseClient,
  meetingId: string,
  meetingTypeId: string,
  planning: SacramentPlanningData,
  people: PersonOption[],
) {
  const [planned, roleAssignments, elementNotes, visitingAuthorities, announcementsByPlannedElement, bishop] =
    await Promise.all([
      readPlannedElements(supabase, meetingId),
      readRoleAssignments(supabase, meetingId, "sacrament_assignments"),
      readElementNotes(supabase, meetingId),
      readVisitingAuthorities(supabase, meetingId),
      readAnnouncementsByPlannedElement(supabase, meetingId),
      supabase.from("callings").select("current_holder_id").eq("name", "Bishop").eq("active", true).limit(1).maybeSingle(),
    ]);
  const elements = planned.length ? planned
    : await readTemplateElements(supabase, meetingTypeId, planning.planning?.special_format ?? "standard");
  const blockIds = planned.filter(({ key }) => key === "announcements").map(({ id }) => id);
  const pullableAnnouncements = blockIds.length
    ? (await readPullableAnnouncements(supabase, meetingId)).map(({ id, title }) => ({ id, title })) : [];
  const keys = elements.filter(({ resolution_kind }) => resolution_kind === "person_role").map(({ key }) => key);
  if (elements.some(({ key }) => key === "recognize_music")) keys.push("chorister", "organist");
  if (elements.some(({ key }) => key === "visiting_authorities")) keys.push("visiting_authorities");
  const eligibilityByKey = await readEligiblePeopleByElementKey(supabase, "sacrament-meeting", meetingTypeId, [...new Set(keys)]);

  const inputs: AgendaRowInputs = {
    elements, roleAssignments, elementNotes, isSacrament: true, planning: planning.planning,
    music: planning.music, speakersAdults: planning.speakersAdults, speakersYouth: planning.speakersYouth,
    visitingAuthorities, rabnm: planning.rabnm, callableCallings: [], callableReleases: [], callableRabnm: [],
    wardBusinessSectionOrder: [], announcementsByPlannedElement, pullableAnnouncements: [],
    eligibilityByKey, allPeople: people, defaultPresidingId: bishop.data?.current_holder_id ?? null,
    reviewAnnouncements: [], previousMinutes: null, buildingAssignment: { thisMonth: null, nextMonth: null },
  };
  let closing = elements.findIndex(({ key }) => key === "closing_hymn" || key === "closing_prayer");
  if (closing > 0 && elements[closing - 1].key === "announcements") closing -= 1;
  if (closing === -1) closing = elements.length;
  const activeIds = new Set(people.map(({ id }) => id));
  return {
    blockIds, pullableAnnouncements,
    visitors: elements.some(({ key }) => key === "visiting_authorities")
      ? { rows: visitingAuthorities, eligible: (eligibilityByKey.visiting_authorities ?? []).filter(({ id }) => activeIds.has(id)) }
      : null,
    opening: buildAgendaRows({ ...inputs, elements: elements.slice(0, closing) }),
    closing: buildAgendaRows({ ...inputs, elements: elements.slice(closing) }),
  };
}
