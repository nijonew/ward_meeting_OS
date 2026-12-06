import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { createSessionClient } from "@/src/supabase.server";

export const getSessionStatus = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { data } = await supabase.auth.getUser();
  return { signedIn: Boolean(data.user) };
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
