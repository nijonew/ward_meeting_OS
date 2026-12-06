import { createFileRoute } from "@tanstack/react-router";
import { handleAuthConfirmation } from "../features/auth/email-link.server";

export const Route = createFileRoute("/auth/confirm")({
  server: { handlers: { GET: ({ request }) => handleAuthConfirmation(request) } },
});
