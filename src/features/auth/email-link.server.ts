import type { EmailOtpType } from "@supabase/supabase-js";
import { createSessionClient } from "@/src/supabase.server";

function linkResult(request: Request, path: string) {
  const headers = new Headers({
    Location: new URL(path, request.url).toString(),
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
  });
  return new Response(null, { status: 303, headers });
}

export async function handleAuthCallback(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  if (!code) return linkResult(request, "/login?error=invalid_link");

  const { error } = await createSessionClient().auth.exchangeCodeForSession(code);
  if (error) return linkResult(request, "/login?error=invalid_link");
  return linkResult(request, searchParams.get("next") === "/auth/update-password" ? "/auth/update-password" : "/");
}

function isEmailOtpType(value: string | null): value is EmailOtpType {
  return value === "email" || value === "signup" || value === "invite" ||
    value === "magiclink" || value === "recovery" || value === "email_change";
}

export async function handleAuthConfirmation(request: Request) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  if (!tokenHash || !isEmailOtpType(type)) return linkResult(request, "/login?error=invalid_link");

  const { error } = await createSessionClient().auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) return linkResult(request, "/login?error=invalid_link");
  const reset = type === "recovery" || (type === "email" && searchParams.get("next") === "/auth/update-password");
  return linkResult(request, reset ? "/auth/update-password" : "/");
}
