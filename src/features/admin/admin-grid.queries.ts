import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { getAdminGrid, type AdminGridRequest } from "./admin-grid.functions";

export function adminGridQuery(input: AdminGridRequest) {
  return queryOptions({
    queryKey: ["admin-grid-page", input.table, input.workspace],
    queryFn: () => getAdminGrid({ data: input }),
  });
}

export async function loadAdminGrid(client: QueryClient, input: AdminGridRequest) {
  const data = await client.fetchQuery(adminGridQuery(input));
  if (data.status === "ready") client.setQueryData(["admin-grid", input.table, input.workspace], data.grid);
  return data;
}
