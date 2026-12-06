import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { getCallingGrantOptions, getCallingGrants } from "./calling-grants.functions";
import type { GrantScope } from "./calling-grants.shared";

export const callingGrantKey = ["calling-grants"] as const;
export const callingGrantOptionsQuery = queryOptions({
  queryKey: [...callingGrantKey, "options"],
  queryFn: () => getCallingGrantOptions(),
});

export function callingGrantsQuery(scope: GrantScope) {
  return queryOptions({
    queryKey: [...callingGrantKey, scope.by, scope.id],
    queryFn: () => getCallingGrants({ data: scope }),
  });
}

export async function loadCallingGrants(client: QueryClient, by: GrantScope["by"], next: string, id?: string) {
  const data = await client.fetchQuery(callingGrantOptionsQuery);
  if (data.status === "signed-out") throw redirect({ to: "/login", search: { next } });
  if (data.status !== "ready" || !id) return;
  const exists = by === "calling" ? data.callings.some((calling) => calling.id === id)
    : data.categories.some(({ options }) => options.some((feature) => feature.id === id));
  if (exists) await client.fetchQuery(callingGrantsQuery({ by, id }));
}
