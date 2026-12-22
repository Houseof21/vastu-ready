import Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/env";
import {
  billingConfigured,
  billingEnforced,
  bestPlan,
  planForPrice,
  type BillingEnv,
  type PaidPlanId,
  type PlanId,
  type PriceIds,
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

export function stripePrices(): PriceIds {
  return {
    starter: process.env.STRIPE_PRICE_STARTER || undefined,
    pro: process.env.STRIPE_PRICE_PRO || undefined,
    team: process.env.STRIPE_PRICE_TEAM || undefined,
    brokerage: process.env.STRIPE_PRICE_BROKERAGE || undefined,
  };
}

export function priceForPlan(plan: PaidPlanId): string | null {
  return stripePrices()[plan] ?? null;
}

let stripe: Stripe | null = null;
export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  stripe ??= new Stripe(key);
  return stripe;
}

type Row = {
  user_id: string;
  plan: PlanId;
  status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  seats: number | null;
  org_id: string | null;
};

const COLS = "user_id,plan,status,current_period_end,cancel_at_period_end,stripe_customer_id,stripe_subscription_id,seats,org_id";

export function rowToRecord(row: Pick<Row, "plan" | "status" | "current_period_end" | "cancel_at_period_end"> | null): SubscriptionRecord | null {
  if (!row) return null;
  return {
    plan: row.plan,
    status: row.status,
    currentPeriodEnd: row.current_period_end ? Date.parse(row.current_period_end) : null,
    cancelAtPeriodEnd: !!row.cancel_at_period_end,
  };
}

export type OwnSubscription = SubscriptionRecord & {
  customerId: string | null;
  subscriptionId: string | null;
  seats: number;
  orgId: string | null;
};

/** Read the user's own subscription row (works with the RLS-scoped user client). */
export async function readSubscription(sb: SupabaseClient, userId: string): Promise<OwnSubscription | null> {
  const { data, error } = await sb.from("subscriptions").select(COLS).eq("user_id", userId).maybeSingle();
  if (error || !data) return null;
  const r = data as Row;
  return { ...rowToRecord(r)!, customerId: r.stripe_customer_id, subscriptionId: r.stripe_subscription_id, seats: r.seats ?? 1, orgId: r.org_id };
}

export type Access = { plan: PlanId; own: OwnSubscription | null; viaTeam: boolean };

/**
 * What the user can use: their own plan, or the Team/Brokerage plan of a team they
 * belong to. RLS returns only their own row plus their teams' rows.
 */
export async function readAccess(sb: SupabaseClient, userId: string): Promise<Access> {
  const { data } = await sb.from("subscriptions").select(COLS).limit(50);
  const rows = (data ?? []) as Row[];
  const mine = rows.find((r) => r.user_id === userId) ?? null;
  const own: OwnSubscription | null = mine
    ? { ...rowToRecord(mine)!, customerId: mine.stripe_customer_id, subscriptionId: mine.stripe_subscription_id, seats: mine.seats ?? 1, orgId: mine.org_id }
    : null;
  const team = rows.filter((r) => r.user_id !== userId && r.org_id).map((r) => rowToRecord(r)!);
  const plan = bestPlan(own, team);
  const ownPlan = bestPlan(own, []);
  return { plan, own, viaTeam: plan !== ownPlan };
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
    plan: planForPrice(priceId, stripePrices()) ?? planFromMetadata(s.metadata?.plan) ?? "pro",
    seats: Math.max(1, Math.min(500, items[0]?.quantity ?? 1)),
    status: s.status,
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    cancel_at_period_end: !!s.cancel_at_period_end,
    updated_at: new Date().toISOString(),
  };
}

function planFromMetadata(v: string | undefined): PaidPlanId | null {
  return v === "starter" || v === "pro" || v === "team" || v === "brokerage" ? v : null;
}
