import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";
import { getStripe, isBillingConfigured, priceForPlan, readSubscription } from "@/lib/billing-server";
import { env } from "@/lib/env";

const Body = z.object({ plan: z.enum(["pro", "team"]) });

/** Start a Stripe Checkout session for the signed-in user. */
export async function POST(req: NextRequest) {
  if (!isBillingConfigured()) {
    return NextResponse.json({ error: "Billing isn't configured yet." }, { status: 503 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Unknown plan." }, { status: 400 });
  const price = priceForPlan(parsed.data.plan);
  if (!price) return NextResponse.json({ error: "This plan has no Stripe price configured." }, { status: 503 });

  const sb = await getServerSupabase();
  const user = sb ? (await sb.auth.getUser()).data.user : null;
  if (!sb || !user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const stripe = getStripe()!;
  const existing = await readSubscription(sb, user.id);
  const origin = env.appUrl.replace(/\/$/, "") || req.nextUrl.origin;
  const trialDays = Number.parseInt(process.env.STRIPE_TRIAL_DAYS ?? "14", 10);

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price, quantity: 1 }],
    client_reference_id: user.id,
    ...(existing?.customerId ? { customer: existing.customerId } : { customer_email: user.email ?? undefined }),
    subscription_data: {
      metadata: { user_id: user.id },
      ...(Number.isFinite(trialDays) && trialDays > 0 && !existing?.customerId ? { trial_period_days: trialDays } : {}),
    },
    metadata: { user_id: user.id },
    allow_promotion_codes: true,
    success_url: `${origin}/settings?billing=success`,
    cancel_url: `${origin}/pricing?billing=canceled`,
  });
  return NextResponse.json({ url: session.url });
}
