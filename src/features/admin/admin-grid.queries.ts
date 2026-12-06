import { queryOptions } from "@tanstack/react-query";
import { getAdminGrid, type AdminGridRequest } from "./admin-grid.functions";

export function adminGridQuery(input: AdminGridRequest) {
  return queryOptions({
    queryKey: ["admin-grid", input.table, input.workspace],
    queryFn: () => getAdminGrid({ data: input }),
  });
}
