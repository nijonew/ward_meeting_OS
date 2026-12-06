import { queryOptions } from "@tanstack/react-query";
import { getCalling, getCallingRoster } from "./roster.functions";

export const callingKey = ["callings"] as const;
export const callingRosterQuery = queryOptions({
  queryKey: [...callingKey, "roster"],
  queryFn: () => getCallingRoster(),
});
export function callingQuery(id: string) {
  return queryOptions({
    queryKey: [...callingKey, "detail", id],
    queryFn: () => getCalling({ data: id }),
  });
}
