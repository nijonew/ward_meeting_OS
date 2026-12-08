import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { createSessionClient } from "@/src/supabase.server";
import { readSessionUser } from "@/lib/supabase/session-user";

export const getSessionStatus = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  return {
    signedIn: Boolean(user),
    // "Signed in as" name + feature tooltip, restored per design.md --
    // hovering shows the account's current features, same debugging
    // aid this app has always had for "testing against the wrong
    // account without realizing it" once roles became calling-derived.
    whoAmI: profile?.display_name || profile?.email || null,
    featureList: profile && profile.features.size > 0 ? Array.from(profile.features).sort().join(", ") : "no features",
  };
});

export const signIn = createServerFn({ method: "POST" })
  .validator((input: FormData) => {
    if (!(input instanceof FormData)) throw new Error("Expected a sign-in form.");
    const email = input.get("email");
    const password = input.get("password");
    if (typeof email !== "string" || typeof password !== "string") {
      throw new Error("Enter your email and password.");
    }
    return { email: email.trim(), password };
  })
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (!data.email || !data.password) return { error: "Enter your email and password." };
    const { error } = await createSessionClient().auth.signInWithPassword(data);
    return error
      ? { error: "Could not sign in. Check your email and password and try again." }
      : { success: true };
  });

export const signOut = createServerFn({ method: "POST" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const { error } = await createSessionClient().auth.signOut({ scope: "local" });
  if (error) throw new Error("Could not sign out.");
});
