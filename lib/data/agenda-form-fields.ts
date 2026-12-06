import type { AgendaRow } from "./agenda-rows";

export function agendaFieldGroups(row: AgendaRow): Record<string, string>[] {
  switch (row.kind) {
    case "person":
    case "text":
      return [{ [row.field]: row.value }];
    case "person_text":
      return [{ [row.personField]: row.personValue }, { [row.textField]: row.textValue }];
    case "speaker":
      return [
        { [row.personField]: row.personValue, [row.guestField]: row.guestValue },
        { [row.topicField]: row.topicValue },
      ];
    case "music":
      return [{
        [row.numberField]: row.numberValue, [row.titleField]: row.titleValue,
        ...(row.showPerformer && { [row.performerField]: row.performerValue }),
      }];
    case "recognize_music":
      return [
        { [row.choristerPersonField]: row.choristerValue, [row.choristerGuestField]: row.choristerGuestValue },
        { [row.organistPersonField]: row.organistValue, [row.organistGuestField]: row.organistGuestValue },
      ];
    case "stake_business":
      return [{ [row.toggleField]: row.hasStakeBusiness ? "on" : "" }, { [row.announcerField]: row.announcerValue }];
    default:
      return [];
  }
}

export function editableAgendaFields(row: AgendaRow): string[] {
  return agendaFieldGroups(row).flatMap((fields) => Object.keys(fields));
}

export function buildAgendaPatch(form: FormData, groups: Record<string, string>[]): FormData {
  const patch = new FormData();
  patch.set("meeting_id", String(form.get("meeting_id") ?? ""));
  const submitted = new Map(form);
  const expected: Record<string, string> = {};
  for (const group of groups) {
    const fields = Object.entries(group);
    const hasChange = fields.some(([key, value]) => {
      const next = submitted.get(key);
      return typeof next === "string" && next !== value;
    });
    if (!hasChange) continue;
    for (const [key, value] of fields) {
      const next = submitted.get(key);
      if (typeof next !== "string") continue;
      patch.set(key, next);
      expected[key] = value;
    }
  }
  patch.set("agenda_baseline", JSON.stringify(expected));
  return patch;
}

export function parseAgendaBaseline(input: FormDataEntryValue | null): Map<string, string> | null {
  if (typeof input !== "string" || input.length > 100_000) return null;
  try {
    const record: unknown = JSON.parse(input);
    if (!record || typeof record !== "object" || Array.isArray(record)) return null;
    const entries = Object.entries(record);
    return entries.every(([, value]) => typeof value === "string") ? new Map(entries) : null;
  } catch {
    return null;
  }
}
