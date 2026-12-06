import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { createSessionClient } from "@/src/supabase.server";

function accountFields(input: FormData) {
  if (!(input instanceof FormData)) throw new Error("Expected an account form.");
  const read = (name: string) => {
    const value = input.get(name);
    return typeof value === "string" ? value : "";
  };
  return {
    firstName: read("firstName").trim(),
    email: read("email").trim(),
    password: read("password"),
    confirm: read("confirm"),
  };
}

function passwordError(password: string, confirm: string) {
  if (password.length < 8) return "Use at least 8 characters.";
  if (password !== confirm) return "Passwords don’t match.";
}

function callbackUrl(next: "/" | "/auth/update-password") {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) throw new Error("Configure NEXT_PUBLIC_SITE_URL for auth emails.");
  const callback = new URL("/auth/callback", siteUrl);
  callback.searchParams.set("next", next);
  return callback.toString();
}

export const requestAccess = createServerFn({ method: "POST" })
  .validator(accountFields)
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (!data.firstName || !data.email) return { error: "Enter your first name and email." };
    const invalid = passwordError(data.password, data.confirm);
    if (invalid) return { error: invalid };

    const supabase = createSessionClient();
    const { data: signup, error } = await supabase.auth.signUp({
      email: data.email,
      password: data.password,
      options: { emailRedirectTo: callbackUrl("/") },
    });
    if (error) return { error: "Could not request access. Try again." };
    if (signup.user) {
      const { error: profileError } = await supabase.rpc("set_signup_display_name", {
        target_id: signup.user.id,
        new_name: data.firstName,
      });
      if (profileError) console.error("Could not set signup display name", profileError.code);
    }
    return { success: true };
  });

export const requestPasswordReset = createServerFn({ method: "POST" })
  .validator(accountFields)
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (!data.email) return { error: "Enter your email address." };

    const { error } = await createSessionClient().auth.resetPasswordForEmail(data.email, {
      redirectTo: callbackUrl("/auth/update-password"),
    });
    if (error) console.error("Could not send password reset email", error.code);
    return { success: true };
  });

export const updatePassword = createServerFn({ method: "POST" })
  .validator(accountFields)
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const invalid = passwordError(data.password, data.confirm);
    if (invalid) return { error: invalid };

    const supabase = createSessionClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { error: "Open a valid password reset link and try again." };
    const { error } = await supabase.auth.updateUser({ password: data.password });
    return error ? { error: "Could not update your password. Try again." } : { success: true };
  });
