import type { QueryClient } from "@tanstack/react-query";
import { invalidateAdminGrid } from "../admin/admin-grid-cache.ts";

export async function invalidateTeachingChanges(client: QueryClient, teachingClass: string) {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["teaching-schedules"] }),
    invalidateAdminGrid(client, "teaching_assignments"),
  ]);
  // Grid reads use the page query. Refresh that query before the grids read it.
  await client.invalidateQueries({ queryKey: ["teaching-grid", teachingClass] });
}
