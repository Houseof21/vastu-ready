import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { env, isSupabaseConfigured } from "@/lib/env";

/**
 * Refresh the Supabase auth session on each request so server components and
 * route handlers see a valid user. A complete no-op when Supabase isn't
 * configured, so the credential-free demo is unaffected.
 *
 * Per Supabase SSR guidance: create the client and call getUser() with no code
 * in between, and always return the `response` object so refreshed auth cookies
 * are written back to the browser.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  if (!isSupabaseConfigured()) return response;

  const supabase = createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Do NOT insert logic between the client creation and getUser().
  await supabase.auth.getUser();
  return response;
}
