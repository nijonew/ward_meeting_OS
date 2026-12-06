import { createClient } from "@supabase/supabase-js";

// The daily maintenance route uses a service role after checking its bearer token.
export function createServiceRoleClient(url: string | undefined) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set the Supabase URL and service role key for the daily maintenance job.");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
