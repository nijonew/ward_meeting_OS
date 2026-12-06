import { queryOptions } from "@tanstack/react-query";
import { getSessionStatus } from "./session.functions";

export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: () => getSessionStatus(),
  staleTime: 0,
  refetchOnMount: false,
});
