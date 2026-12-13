import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * Auth callback: exchanges the `?code` from a magic link or email-confirmation
 * link for a session cookie, then redirects into the app. When Supabase isn't
 * configured, there's nothing to exchange — just redirect home.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next") || "/feed";

  if (code) {
    const supabase = await getServerSupabase();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        return NextResponse.redirect(new URL(`/sign-in?error=${encodeURIComponent(error.message)}`, url.origin));
      }
    }
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
