import Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/env";
import {
  billingConfigured,
  billingEnforced,
  planForPrice,
  type BillingEnv,
  type PlanId,
  type SubscriptionRecord,
} from "@/domain/billing";

/** Server-only Stripe + subscription helpers. Never import from client code. */

export function billingEnv(): BillingEnv {
  return {
    stripeSecretKey: process.env.STRIPE_SECRET_KEY,
    supabaseConfigured: isSupabaseConfigured(),
    enforcedFlag: process.env.BILLING_ENFORCED,
  };
}

export const isBillingConfigured = () => billingConfigured(billingEnv());
export const isBillingEnforced = () => billingEnforced(billingEnv());

export function stripePrices(): { pro?: string; team?: string } {
  return { pro: process.env.STRIPE_PRICE_PRO || undefined, team: process.env.STRIPE_PRICE_TEAM || undefined };
}

export function priceForPlan(plan: PlanId): string | null {
  const p = stripePrices();
  return plan === "pro" ? (p.pro ?? null) : plan === "team" ? (p.team ?? null) : null;
}

let stripe: Stripe | null = null;
export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  stripe ??= new Stripe(key);
  return stripe;
}

type Row = {
  plan: PlanId;
  status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  stripe_customer_id: string | null;
};

export function rowToRecord(row: Pick<Row, "plan" | "status" | "current_period_end" | "cancel_at_period_end"> | null): SubscriptionRecord | null {
  if (!row) return null;
  return {
    plan: row.plan,
    status: row.status,
    currentPeriodEnd: row.current_period_end ? Date.parse(row.current_period_end) : null,
    cancelAtPeriodEnd: !!row.cancel_at_period_end,
  };
}

/** Read the user's subscription row (works with the RLS-scoped user client). */
export async function readSubscription(
  sb: SupabaseClient,
  userId: string,
): Promise<(SubscriptionRecord & { customerId: string | null }) | null> {
  const { data, error } = await sb
    .from("subscriptions")
    .select("plan,status,current_period_end,cancel_at_period_end,stripe_customer_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return null;
  const rec = rowToRecord(data as Row)!;
  return { ...rec, customerId: (data as Row).stripe_customer_id };
}

/**
 * Normalize a Stripe Subscription into our row. In current Stripe API versions
 * the billing period lives on subscription ITEMS, so we take the latest item end.
 */
export function subscriptionToRow(s: Stripe.Subscription) {
  const items = s.items?.data ?? [];
  const priceId = items[0]?.price?.id ?? null;
  const periodEnd = items.reduce<number | null>(
    (m, it) => (typeof it.current_period_end === "number" ? Math.max(m ?? 0, it.current_period_end) : m),
    null,
  );
  return {
    stripe_customer_id: typeof s.customer === "string" ? s.customer : s.customer.id,
    stripe_subscription_id: s.id,
    plan: planForPrice(priceId, stripePrices()) ?? "pro",
    status: s.status,
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    cancel_at_period_end: !!s.cancel_at_period_end,
    updated_at: new Date().toISOString(),
  };
}
