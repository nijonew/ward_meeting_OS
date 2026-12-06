import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/teaching-calendar")({
  beforeLoad: () => { throw redirect({ to: "/youth-teaching-planning", search: { through: undefined, class: undefined } }); },
});
