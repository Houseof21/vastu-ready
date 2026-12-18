import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/**
 * Service-role Supabase client — SERVER ONLY (webhooks, cron). Bypasses RLS, so
 * it must never be imported by client components or exposed to the browser.
 * Returns null when the URL or service-role key isn't configured.
 */
export function getAdminSupabase() {
  if (typeof window !== "undefined") throw new Error("getAdminSupabase is server-only");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!env.supabaseUrl || !key) return null;
  return createClient(env.supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
