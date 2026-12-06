import { queryOptions } from "@tanstack/react-query";
import { getAssignmentHistory, getHistoryAccess } from "./history.functions";

export const historyQuery = queryOptions({ queryKey: ["speaker-prayer-history"], queryFn: () => getAssignmentHistory() });
export const historyAccessQuery = queryOptions({ queryKey: ["speaker-prayer-history-access"], queryFn: () => getHistoryAccess() });
