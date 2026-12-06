export function publicProgramAccess({
  cancelled, stage, date, today, hour, canPlan, canPreview,
}: {
  cancelled: boolean;
  stage: string;
  date: string;
  today: string;
  hour: number;
  canPlan: boolean;
  canPreview: boolean;
}): "cancelled" | "planner" | "public" | "check-preview" | "unavailable" {
  if (cancelled) return "cancelled";
  if (canPlan) return "planner";
  if (stage === "archived") return "unavailable";
  if (date === today && hour >= 6) return "public";
  return canPreview ? "check-preview" : "unavailable";
}
