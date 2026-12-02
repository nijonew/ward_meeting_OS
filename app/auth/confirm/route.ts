import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

/**
 * Handles a password-reset email link via Supabase's `token_hash` flow --
 * a genuinely different mechanism than /auth/callback's PKCE `?code=`
 * flow, which every link in this app used exclusively before this.
 *
 * Built 2026-12-01, after a real report: a ward member clicked their
 * password-reset email's link and landed back on a bare /login page
 * instead of the "set a new password" form. Root cause, confirmed by
 * reading the code (no live repro needed -- this is how PKCE recovery
 * links work by design, not an app bug): /auth/callback's
 * `exchangeCodeForSession(code)` only succeeds when the browser presenting
 * the code also holds the matching `code_verifier` cookie that was set
 * when `resetPasswordForEmail` was originally called -- which means the
 * link only ever works if it's opened in the exact same browser the
 * "Forgot your password?" form was submitted from. Opening it anywhere
 * else (a different browser, a different device, or a phone's Mail app
 * handing it to its own default browser instead of the one someone
 * actually requested the reset from) fails every single time, silently --
 * see /auth/callback's own error-surfacing fix, and the login page's new
 * error display, both shipped alongside this route for the same report.
 *
 * A `token_hash` has no such requirement -- it's a standalone credential
 * good for one use, checkable from any browser or device, which is
 * exactly what a password-reset link needs to survive "I got the email on
 * my phone but requested it on my computer."
 *
 * **Requires a one-time, manual change in the Supabase dashboard that
 * this assistant cannot make directly**: Authentication -> Email
 * Templates -> "Reset Password" still links to `{{ .ConfirmationURL }}`,
 * which always produces a PKCE /auth/callback link regardless of what
 * this route does -- this route is unreachable until that template is
 * changed to build its own link against this route instead, with
 * `{{ .TokenHash }}`. See PROJECT_CONTEXT.md's own note on this fix for
 * the exact template text to paste in.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next") ?? "/";

  if (tokenHash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    console.error("[auth/confirm] verifyOtp failed:", error.message);
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(error.message)}`);
  }

  console.error("[auth/confirm] Missing token_hash/type in confirm URL:", request.url);
  return NextResponse.redirect(`${origin}/login?error=missing_token`);
}
