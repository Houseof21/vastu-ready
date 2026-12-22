/**
 * Billing domain — plans, entitlements, and which routes a plan unlocks.
 * Pure and deterministic (unit-tested). Stripe/Supabase I/O lives in
 * lib/billing-server.ts; this file only decides.
 *
 * Enforcement is honest and opt-in: paid features are gated ONLY when billing
 * is actually configured (Stripe + Supabase). Without those keys the app stays
 * an open demo, exactly as before — nothing pretends to charge.
 */

export type PlanId = "free" | "pro" | "team";
export type Feature = "auto_match" | "client_portal" | "hot_sheet" | "alerts";

/** Stripe subscription statuses (subset we act on; unknown strings are inactive). */
export type SubscriptionStatus =
  | "active"
  | "trialing"
  | "past_due"
  | "canceled"
  | "unpaid"
  | "incomplete"
  | "incomplete_expired"
  | "paused";

export type SubscriptionRecord = {
  plan: PlanId;
  status: string;
  /** ms epoch; null when unknown. */
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
};

const PLAN_FEATURES: Record<PlanId, Feature[]> = {
  free: [],
  pro: ["auto_match", "client_portal", "hot_sheet", "alerts"],
  team: ["auto_match", "client_portal", "hot_sheet", "alerts"],
};

export const FEATURE_LABEL: Record<Feature, string> = {
  auto_match: "Auto-match shortlists",
  client_portal: "Client portal",
  hot_sheet: "MLS hot sheet",
  alerts: "Saved-search alerts",
};

/** Active, trialing, and past_due (Stripe retry grace) keep access. */
export function isActiveStatus(status: string | null | undefined): boolean {
  return status === "active" || status === "trialing" || status === "past_due";
}

/** The plan a user effectively has right now (free when lapsed or absent). */
export function effectivePlan(sub: SubscriptionRecord | null, now = Date.now()): PlanId {
  if (!sub || !isActiveStatus(sub.status)) return "free";
  // A canceled-at-period-end sub keeps access until the period actually ends.
  if (sub.currentPeriodEnd != null && sub.currentPeriodEnd < now && sub.status !== "past_due") return "free";
  return sub.plan;
}

export function entitlements(sub: SubscriptionRecord | null, now = Date.now()): Feature[] {
  return PLAN_FEATURES[effectivePlan(sub, now)];
}

export function hasFeature(sub: SubscriptionRecord | null, feature: Feature, now = Date.now()): boolean {
  return entitlements(sub, now).includes(feature);
}

/** Route prefixes that need a paid feature. Pages AND their API routes. */
// The shared workspace (/workspace, /home, /inbox, /tours) is NOT gated: invited
// buyers must reach it without a plan. Access to its data is enforced by RLS
// (members and the agent side only). Agent tools for running clients stay paid.
export const GATED_ROUTES: { prefix: string; feature: Feature }[] = [
  { prefix: "/clients", feature: "client_portal" },
  { prefix: "/tasks", feature: "client_portal" },
  { prefix: "/searches", feature: "auto_match" },
  { prefix: "/dashboard", feature: "client_portal" },
  { prefix: "/verify", feature: "client_portal" },
  { prefix: "/pipeline", feature: "client_portal" },
  { prefix: "/transactions", feature: "client_portal" },
  { prefix: "/growth", feature: "client_portal" },
  { prefix: "/hot-sheet", feature: "hot_sheet" },
  { prefix: "/api/mls/hot-sheet", feature: "hot_sheet" },
  { prefix: "/api/hot-sheet", feature: "hot_sheet" },
];

export function featureForPath(pathname: string): Feature | null {
  for (const r of GATED_ROUTES) {
    if (pathname === r.prefix || pathname.startsWith(r.prefix + "/")) return r.feature;
  }
  return null;
}

export type BillingEnv = {
  stripeSecretKey?: string;
  supabaseConfigured: boolean;
  /** Set BILLING_ENFORCED=false to keep billing live but routes open (soft launch). */
  enforcedFlag?: string;
};

/** Billing can take payments only with Stripe + Supabase (accounts) configured. */
export function billingConfigured(e: BillingEnv): boolean {
  return Boolean(e.stripeSecretKey?.trim()) && e.supabaseConfigured;
}

export function billingEnforced(e: BillingEnv): boolean {
  return billingConfigured(e) && (e.enforcedFlag ?? "").toLowerCase() !== "false";
}

/** Map a Stripe Price id back to our plan (env-configured ids). */
export function planForPrice(priceId: string | null | undefined, prices: { pro?: string; team?: string }): PlanId | null {
  if (!priceId) return null;
  if (prices.pro && priceId === prices.pro) return "pro";
  if (prices.team && priceId === prices.team) return "team";
  return null;
}

/** Where to send someone who hits a gated route. */
export function gateRedirect(pathname: string, feature: Feature, signedIn: boolean): string {
  const next = encodeURIComponent(pathname);
  return signedIn ? `/pricing?feature=${feature}&next=${next}` : `/sign-in?next=${next}`;
}
