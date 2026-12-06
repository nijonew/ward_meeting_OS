import { queryOptions } from "@tanstack/react-query";
import { getReminderForm, listReminders } from "./reminders.functions";

import { reminderKey } from "./reminder-cache";

export { reminderKey } from "./reminder-cache";
export const remindersQuery = queryOptions({ queryKey: reminderKey, queryFn: () => listReminders() });

export function reminderFormQuery(id?: string) {
  return queryOptions({
    queryKey: [...reminderKey, "form", id ?? null],
    queryFn: () => getReminderForm({ data: id }),
  });
}
