import { createServerClient } from "@supabase/ssr";
import { getCookies, getRequest, setCookie } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";

export function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error("Configure SUPABASE_URL and SUPABASE_ANON_KEY.");
  }
  return { url, key };
}

export function createPublicClient() {
  const { url, key } = getSupabaseConfig();
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function createSessionClient() {
  const { url, key } = getSupabaseConfig();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => Object.entries(getCookies()).map(([name, value]) => ({ name, value })),
      setAll: (cookies) => {
        const secure = new URL(getRequest().url).protocol === "https:";
        for (const { name, value, options } of cookies) {
          setCookie(name, value, { ...options, httpOnly: true, secure });
        }
      },
    },
  });
}
