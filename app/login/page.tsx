import Link from "next/link";
import { getWardName } from "@/lib/data/ward-settings";
import { LoginForm } from "@/components/auth/LoginForm";

/** Turns a raw `?error=` value (set by /auth/callback or /auth/confirm
 *  when an emailed link's code/token exchange fails) into something a
 *  ward member can actually act on, rather than a bare Supabase error
 *  string or -- before this existed -- nothing at all. Built 2026-12-01
 *  alongside both of those routes' own fixes, after a real report: a
 *  password-reset link silently landed back here with zero indication
 *  anything had gone wrong, since nothing on this page ever read this
 *  param before now. */
function describeAuthError(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes("code verifier") || lower.includes("invalid request")) {
    return "That link doesn't match the browser or device it was requested from. Open it in the same browser you used to request it, or request a new one below.";
  }
  if (lower === "missing_code" || lower === "missing_token" || lower.includes("expired") || lower.includes("invalid")) {
    return "That link is no longer valid -- it may have expired or already been used. Request a new one below.";
  }
  return `We couldn't complete that: ${raw}. Request a new link below.`;
}

/** Converted to an async Server Component 2026-10-03 so the heading can
 *  read the admin-configurable ward name instead of a hardcoded "Ward
 *  OS" -- see components/AppHeader.tsx's own comment for the full
 *  context. The actual sign-in form (the only part needing client
 *  state) moved into LoginForm.tsx. */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const wardName = await getWardName();
  const { error } = await searchParams;

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-6">
      <Link href="/" className="text-xs text-ink-muted hover:text-ink">
        &larr; Home
      </Link>
      <h1 className="mt-2 font-display text-2xl">{wardName} Ward</h1>
      <p className="mt-2 text-sm text-ink-muted">Sign in with your email and password.</p>

      <LoginForm initialError={error ? describeAuthError(error) : undefined} />
    </main>
  );
}
