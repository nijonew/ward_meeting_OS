import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { changeYouthActivitySchedule, getYouthActivityManagement } from "./youth-activities.functions";

const managementKey = ["youth-activity-management"] as const;

export function youthManagementQuery(mode: "rules" | "rotations") {
  return queryOptions({ queryKey: [...managementKey, mode], queryFn: () => getYouthActivityManagement({ data: mode }) });
}

export function useYouthScheduleChange() {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (form: FormData) => changeYouthActivitySchedule({ data: form }),
    onSettled: async (_result, _error, form) => {
      const queries = [client.invalidateQueries({ queryKey: managementKey })];
      if (String(form.get("action")).startsWith("generate-")) {
        for (const queryKey of [["youth-activities"], ["youth-activity-view"], ["scheduled-events"], ["calendar"]]) {
          queries.push(client.invalidateQueries({ queryKey }));
        }
      }
      await Promise.all(queries);
    },
  });

  async function submit(action: string, form = new FormData(), id?: string) {
    form.set("action", action);
    if (id) form.set("id", id);
    try {
      return await mutation.mutateAsync(form);
    } catch {
      return { error: "Could not save the youth activity schedule." };
    }
  }
  return { mutation, submit };
}
