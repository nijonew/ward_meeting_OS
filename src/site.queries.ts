import { queryOptions } from "@tanstack/react-query";
import { getSiteDetails } from "./site.functions";

export const siteDetailsQuery = queryOptions({
  queryKey: ["site-details"],
  queryFn: () => getSiteDetails(),
});
