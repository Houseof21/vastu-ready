import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { isSupabaseConfigured } from "@/lib/env";
import { bestPlan, billingEnforced, featureForPath, gateRedirect, planFeatures, type PlanId } from "@/domain/billing";
import { embedSlug, frameAncestors } from "@/domain/embed";

/** Clickjacking protection: nothing is frameable except /embed/<slug> on allow-listed sites. */
async function withFrameHeaders(res: NextResponse, path: string, supabase: Awaited<ReturnType<typeof updateSession>>["supabase"]): Promise<NextResponse> {
  let allowed: string[] = [];
  const slug = embedSlug(path);
  if (slug && supabase) {
    const { data } = await supabase.from("agent_pages").select("embed_domains").eq("slug", slug).eq("enabled", true).maybeSingle();
    allowed = ((data as { embed_domains?: string[] } | null)?.embed_domains ?? []) as string[];
  }
  res.headers.set("Content-Security-Policy", `frame-ancestors ${frameAncestors(path, allowed)}`);
  if (!slug) res.headers.set("X-Frame-Options", "DENY");
  return res;
}

/**
 * Next 16 proxy (formerly "middleware"):
 *  1. keep the Supabase auth session fresh on every request (no-op in demo);
 *  2. when billing is ENFORCED (Stripe + Supabase configured), gate paid routes:
 *     signed-out → /sign-in, no active plan → /pricing (APIs get 401/402 JSON).
 * In the credential-free demo nothing is gated.
 */
export async function proxy(request: NextRequest) {
  const res = await gate(request);
  return withFrameHeaders(res.response, request.nextUrl.pathname, res.supabase);
}

async function gate(request: NextRequest): Promise<{ response: NextResponse; supabase: Awaited<ReturnType<typeof updateSession>>["supabase"] }> {
  const session = await updateSession(request);
  const path = request.nextUrl.pathname;
  const feature = featureForPath(path);
  const enforced = billingEnforced({
    stripeSecretKey: process.env.STRIPE_SECRET_KEY,
    supabaseConfigured: isSupabaseConfigured(),
    enforcedFlag: process.env.BILLING_ENFORCED,
  });
  if (!feature || !enforced || !session.supabase) return { response: session.response, supabase: session.supabase };

  let allowed = false;
  if (session.userId) {
    // RLS returns the user's own row plus their teams' rows (Team/Brokerage cover members).
    const { data } = await session.supabase
      .from("subscriptions")
      .select("user_id,org_id,plan,status,current_period_end,cancel_at_period_end")
      .limit(50);
    const rows = (data ?? []) as {
      user_id: string;
      org_id: string | null;
      plan: PlanId;
      status: string;
      current_period_end: string | null;
      cancel_at_period_end: boolean;
    }[];
    const rec = (r: (typeof rows)[number]) => ({
      plan: r.plan,
      status: r.status,
      currentPeriodEnd: r.current_period_end ? Date.parse(r.current_period_end) : null,
      cancelAtPeriodEnd: r.cancel_at_period_end,
    });
    const mine = rows.find((r) => r.user_id === session.userId);
    const plan = bestPlan(mine ? rec(mine) : null, rows.filter((r) => r.user_id !== session.userId && r.org_id).map(rec));
    allowed = planFeatures(plan).includes(feature);
  }
  if (allowed) return { response: session.response, supabase: session.supabase };

  if (path.startsWith("/api/")) {
    return {
      response: NextResponse.json(
        { error: session.userId ? "This feature needs an active plan." : "Sign in first.", feature },
        { status: session.userId ? 402 : 401 },
      ),
      supabase: session.supabase,
    };
  }
  const redirect = NextResponse.redirect(new URL(gateRedirect(path, feature, !!session.userId), request.url));
  // Carry refreshed auth cookies onto the redirect.
  session.response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
  return { response: redirect, supabase: session.supabase };
}

export const config = {
  // Run on all paths except static assets and image files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
