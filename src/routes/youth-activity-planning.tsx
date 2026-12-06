import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/youth-activity-planning")({
  beforeLoad: () => { throw redirect({ to: "/youth-activities", search: { readonly: undefined } }); },
});
