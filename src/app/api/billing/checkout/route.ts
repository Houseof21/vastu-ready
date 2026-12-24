import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";
import { getStripe, isBillingConfigured, priceForPlan, readSubscription } from "@/lib/billing-server";
import { isActiveStatus, isPurchasable, normalizeSeats, SEAT_RULES } from "@/domain/billing";
import { env } from "@/lib/env";

const Body = z.object({
  plan: z.enum(["starter", "pro", "team", "brokerage"]),
  seats: z.number().int().positive().max(500).optional(),
});

/**
 * Start a Stripe Checkout session, or switch an existing subscription to another
 * plan (one subscription per person; never a second one). Team and Brokerage are
 * per-seat prices, so the seat count is the line-item quantity.
 */
export async function POST(req: NextRequest) {
  if (!isBillingConfigured()) {
    return NextResponse.json({ error: "Billing isn't configured yet." }, { status: 503 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Unknown plan." }, { status: 400 });
  const { plan } = parsed.data;
  const price = priceForPlan(plan);
  if (!price) return NextResponse.json({ error: "This plan has no Stripe price configured." }, { status: 503 });
  const rule = SEAT_RULES[plan];
  if (rule.perSeat && (parsed.data.seats ?? 0) > rule.maxSeats)
    return NextResponse.json({ error: `For more than ${rule.maxSeats} seats, contact us for a custom quote.` }, { status: 400 });
  const quantity = rule.perSeat ? normalizeSeats(plan, parsed.data.seats) : 1;

  const sb = await getServerSupabase();
  const user = sb ? (await sb.auth.getUser()).data.user : null;
  if (!sb || !user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const stripe = getStripe()!;
  const existing = await readSubscription(sb, user.id);
  // Retired plans (Team) can't be bought; an existing Team subscriber can still change seats.
  if (!isPurchasable(plan) && !(existing?.plan === plan && isActiveStatus(existing.status)))
    return NextResponse.json({ error: "That plan is no longer offered. Choose Brokerage instead." }, { status: 400 });
  const origin = env.appUrl.replace(/\/$/, "") || req.nextUrl.origin;

  // Already subscribed: change the plan on the existing subscription (prorated).
  if (existing?.subscriptionId && isActiveStatus(existing.status)) {
    const current = await stripe.subscriptions.retrieve(existing.subscriptionId);
    const item = current.items.data[0];
    if (!item) return NextResponse.json({ error: "Your subscription has no billable item. Open Manage billing." }, { status: 409 });
    await stripe.subscriptions.update(current.id, {
      items: [{ id: item.id, price, quantity }],
      proration_behavior: "create_prorations",
      metadata: { ...current.metadata, user_id: user.id, plan },
    });
    return NextResponse.json({ url: `${origin}/settings?billing=updated` });
  }

  const trialDays = Number.parseInt(process.env.STRIPE_TRIAL_DAYS ?? "14", 10);
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [
      {
        price,
        quantity,
        ...(rule.perSeat ? { adjustable_quantity: { enabled: true, minimum: rule.minSeats, maximum: rule.maxSeats } } : {}),
      },
    ],
    client_reference_id: user.id,
    ...(existing?.customerId ? { customer: existing.customerId } : { customer_email: user.email ?? undefined }),
    subscription_data: {
      metadata: { user_id: user.id, plan },
      ...(Number.isFinite(trialDays) && trialDays > 0 && !existing?.customerId ? { trial_period_days: trialDays } : {}),
    },
    metadata: { user_id: user.id, plan },
    allow_promotion_codes: true,
    success_url: `${origin}/settings?billing=success`,
    cancel_url: `${origin}/pricing?billing=canceled`,
  });
  return NextResponse.json({ url: session.url });
}
