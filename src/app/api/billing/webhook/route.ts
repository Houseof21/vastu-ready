import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { getStripe, subscriptionToRow } from "@/lib/billing-server";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Stripe webhook → public.subscriptions (service role). Signature-verified with
 * STRIPE_WEBHOOK_SECRET; anything unverified is rejected. Subscribe the endpoint
 * to: checkout.session.completed, customer.subscription.created/updated/deleted.
 */
export async function POST(req: NextRequest) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const admin = getAdminSupabase();
  if (!stripe || !secret || !admin) {
    return NextResponse.json({ error: "Webhook not configured." }, { status: 503 });
  }
  const sig = req.headers.get("stripe-signature");
  if (!sig) return NextResponse.json({ error: "Missing signature." }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(await req.text(), sig, secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  async function upsertFor(sub: Stripe.Subscription, userIdHint: string | null) {
    const row = subscriptionToRow(sub);
    let userId = userIdHint || sub.metadata?.user_id || null;
    if (!userId) {
      const { data } = await admin!
        .from("subscriptions")
        .select("user_id")
        .eq("stripe_customer_id", row.stripe_customer_id)
        .maybeSingle();
      userId = (data as { user_id?: string } | null)?.user_id ?? null;
    }
    if (!userId) return; // can't attribute — ignore rather than guess
    const { error } = await admin!.from("subscriptions").upsert({ user_id: userId, ...row }, { onConflict: "user_id" });
    if (error) throw new Error(error.message);
    // Team/Brokerage: point the subscription at the team the payer owns and set its
    // seat limit to the paid seat count (or release it when the plan lapses or changes).
    const { error: seatErr } = await admin!.rpc("apply_subscription_seats", { p_user: userId });
    if (seatErr) throw new Error(seatErr.message);
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object;
        if (s.mode === "subscription" && s.subscription) {
          const subId = typeof s.subscription === "string" ? s.subscription : s.subscription.id;
          const sub = await stripe.subscriptions.retrieve(subId);
          await upsertFor(sub, s.client_reference_id ?? s.metadata?.user_id ?? null);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await upsertFor(event.data.object, null);
        break;
      default:
        break;
    }
  } catch (e) {
    // 500 → Stripe retries delivery.
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
