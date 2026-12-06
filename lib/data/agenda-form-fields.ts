import type { AgendaRow } from "./agenda-rows";

export function editableAgendaFields(row: AgendaRow): string[] {
  switch (row.kind) {
    case "person":
    case "text":
      return [row.field];
    case "person_text":
      return [row.personField, row.textField];
    case "speaker":
      return [row.personField, row.guestField, row.topicField];
    case "music":
      return row.showPerformer
        ? [row.numberField, row.titleField, row.performerField]
        : [row.numberField, row.titleField];
    case "recognize_music":
      return [row.choristerPersonField, row.choristerGuestField, row.organistPersonField, row.organistGuestField];
    case "stake_business":
      return [row.toggleField, row.announcerField];
    default:
      return [];
  }
}
