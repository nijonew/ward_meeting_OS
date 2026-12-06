import { createFileRoute } from "@tanstack/react-router";
import { handleAuthCallback } from "../features/auth/email-link.server";

export const Route = createFileRoute("/auth/callback")({
  server: { handlers: { GET: ({ request }) => handleAuthCallback(request) } },
});
