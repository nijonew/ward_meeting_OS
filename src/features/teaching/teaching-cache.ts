import type { QueryClient } from "@tanstack/react-query";
import { invalidateAdminGrid } from "../admin/admin-grid-cache.ts";

export async function invalidateTeachingChanges(client: QueryClient, teachingClass: string) {
  await Promise.all([
    client.invalidateQueries({
      queryKey: ["teaching-schedules"],
      predicate: ({ queryKey: [, mode, search] }) => {
        const selectedClass = (search as { class?: string } | undefined)?.class;
        return mode !== "youth-edit" || !selectedClass || selectedClass === teachingClass;
      },
    }),
    invalidateAdminGrid(client, "teaching_assignments"),
  ]);
}
