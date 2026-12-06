import type { QueryClient } from "@tanstack/react-query";

export async function invalidateAdminGrid(client: QueryClient, table: string) {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["admin-grid-page", table] }),
    client.invalidateQueries({ queryKey: ["admin-grid", table] }),
  ]);
}
