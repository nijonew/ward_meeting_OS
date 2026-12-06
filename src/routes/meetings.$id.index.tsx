import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/meetings/$id/")({
  beforeLoad: ({ params }) => { throw redirect({ to: "/meetings/$id/planning", params }); },
});
