import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { isSupabaseConfigured } from "@/lib/env";
import { billingEnforced, featureForPath, gateRedirect, hasFeature, type PlanId } from "@/domain/billing";

/**
 * Next 16 proxy (formerly "middleware"):
 *  1. keep the Supabase auth session fresh on every request (no-op in demo);
 *  2. when billing is ENFORCED (Stripe + Supabase configured), gate paid routes:
 *     signed-out → /sign-in, no active plan → /pricing (APIs get 401/402 JSON).
 * In the credential-free demo nothing is gated.
 */
export async function proxy(request: NextRequest) {
  const session = await updateSession(request);
  const path = request.nextUrl.pathname;
  const feature = featureForPath(path);
  const enforced = billingEnforced({
    stripeSecretKey: process.env.STRIPE_SECRET_KEY,
    supabaseConfigured: isSupabaseConfigured(),
    enforcedFlag: process.env.BILLING_ENFORCED,
  });
  if (!feature || !enforced || !session.supabase) return session.response;

  let allowed = false;
  if (session.userId) {
    const { data } = await session.supabase
      .from("subscriptions")
      .select("plan,status,current_period_end,cancel_at_period_end")
      .eq("user_id", session.userId)
      .maybeSingle();
    const row = data as {
      plan: PlanId;
      status: string;
      current_period_end: string | null;
      cancel_at_period_end: boolean;
    } | null;
    allowed = hasFeature(
      row
        ? {
            plan: row.plan,
            status: row.status,
            currentPeriodEnd: row.current_period_end ? Date.parse(row.current_period_end) : null,
            cancelAtPeriodEnd: row.cancel_at_period_end,
          }
        : null,
      feature,
    );
  }
  if (allowed) return session.response;

  if (path.startsWith("/api/")) {
    return NextResponse.json(
      { error: session.userId ? "This feature needs an active plan." : "Sign in first.", feature },
      { status: session.userId ? 402 : 401 },
    );
  }
  const redirect = NextResponse.redirect(new URL(gateRedirect(path, feature, !!session.userId), request.url));
  // Carry refreshed auth cookies onto the redirect.
  session.response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
  return redirect;
}

export const config = {
  // Run on all paths except static assets and image files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
