export const runtimeEnvironmentKeys = [
  "APP_URL", "SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY",
  "CRON_SECRET", "GMAIL_SMTP_USER", "GMAIL_SMTP_APP_PASSWORD",
] as const;

export function getAppOrigin() {
  const value = process.env.APP_URL;
  if (!value) throw new Error("Set APP_URL to the public address of Ward OS.");
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
    url.pathname !== "/" || url.search || url.hash) {
    throw new Error("APP_URL must be an HTTP or HTTPS origin.");
  }
  return url.origin;
}
