/**
 * Billing domain — plans, entitlements, and which routes a plan unlocks.
 * Pure and deterministic (unit-tested). Stripe/Supabase I/O lives in
 * lib/billing-server.ts; this file only decides.
 *
 * Enforcement is honest and opt-in: paid features are gated ONLY when billing
 * is actually configured (Stripe + Supabase). Without those keys the app stays
 * an open demo, exactly as before — nothing pretends to charge.
 */

export type PlanId = "free" | "starter" | "pro" | "team" | "brokerage";
export type PaidPlanId = Exclude<PlanId, "free">;
export type Feature = "auto_match" | "client_portal" | "hot_sheet" | "alerts" | "growth" | "vastu_ready";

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

const CORE: Feature[] = ["auto_match", "client_portal", "hot_sheet", "alerts"];
const PLAN_FEATURES: Record<PlanId, Feature[]> = {
  free: [],
  starter: CORE,
  pro: [...CORE, "growth", "vastu_ready"],
  team: [...CORE, "growth", "vastu_ready"],
  brokerage: [...CORE, "growth", "vastu_ready"],
};

export const ALL_FEATURES: Feature[] = [...CORE, "growth", "vastu_ready"];

/** Starter's cap on active (not closed/archived) clients per agent. Mirrored in migration 0016. */
export const STARTER_ACTIVE_CLIENT_LIMIT = 15;

/**
 * Brokerage graduated tiers (USD per seat per month). Each seat is priced in its own
 * band, like tax brackets, so adding an agent never lowers the bill and never jumps it.
 * The Stripe price behind STRIPE_PRICE_BROKERAGE must be a per-unit price with
 * tiers_mode "graduated" and exactly these tiers.
 */
export const BROKERAGE_TIERS = [
  { from: 1, upTo: 10, perSeat: 109 },
  { from: 11, upTo: 20, perSeat: 99 },
  { from: 21, upTo: 50, perSeat: 89 },
  { from: 51, upTo: 100, perSeat: 79 },
] as const;
export const BROKERAGE_SELF_SERVE_MAX = 100;

/** Monthly brokerage total for a seat count (graduated). Seats above 100 aren't self-serve → null. */
export function brokerageMonthly(seats: number): number | null {
  if (!Number.isInteger(seats) || seats < 1) return 0;
  if (seats > BROKERAGE_SELF_SERVE_MAX) return null;
  let total = 0;
  for (const t of BROKERAGE_TIERS) {
    const n = Math.max(0, Math.min(seats, t.upTo) - t.from + 1);
    total += n * t.perSeat;
  }
  return total;
}

/** Plans existing subscribers keep but new customers can't buy. */
export const RETIRED_PLANS: readonly PaidPlanId[] = ["team"];
export const isPurchasable = (p: PaidPlanId) => !RETIRED_PLANS.includes(p);

/** Seat rules. Team and Brokerage are billed per seat with a minimum; the others are one seat. */
export const SEAT_RULES: Record<PaidPlanId, { perSeat: boolean; minSeats: number; maxSeats: number }> = {
  starter: { perSeat: false, minSeats: 1, maxSeats: 1 },
  pro: { perSeat: false, minSeats: 1, maxSeats: 1 },
  team: { perSeat: true, minSeats: 5, maxSeats: 500 },
  // Brokerage: graduated per-seat price, 1–100 self-serve; 101+ is a custom (sales) quote.
  brokerage: { perSeat: true, minSeats: 1, maxSeats: BROKERAGE_SELF_SERVE_MAX },
};

export const isPaidPlan = (p: string): p is PaidPlanId => p === "starter" || p === "pro" || p === "team" || p === "brokerage";
export const isSeatPlan = (p: PlanId): boolean => isPaidPlan(p) && SEAT_RULES[p].perSeat;

/** Clamp a requested seat count to what the plan allows (NaN → the minimum). */
export function normalizeSeats(plan: PaidPlanId, requested: number | null | undefined): number {
  const r = SEAT_RULES[plan];
  const n = Number.isFinite(requested) ? Math.floor(requested as number) : r.minSeats;
  return Math.min(r.maxSeats, Math.max(r.minSeats, n));
}

/** Why a seat change can't happen, or null when it can. */
export function seatChangeError(plan: PlanId, seats: number, activeMembers: number): string | null {
  if (!isPaidPlan(plan) || !SEAT_RULES[plan].perSeat) return "Seats can only be changed on Team or Brokerage plans.";
  const r = SEAT_RULES[plan];
  if (!Number.isInteger(seats) || seats < r.minSeats) return `This plan needs at least ${r.minSeats} seats.`;
  if (seats > r.maxSeats) return `Contact us for more than ${r.maxSeats} seats.`;
  if (seats < activeMembers) return `You have ${activeMembers} active members. Remove some before going below ${activeMembers} seats.`;
  return null;
}

export function activeClientLimit(plan: PlanId): number | null {
  return plan === "starter" ? STARTER_ACTIVE_CLIENT_LIMIT : null;
}

const RANK: Record<PlanId, number> = { free: 0, starter: 1, pro: 2, team: 3, brokerage: 4 };

/**
 * The plan a person actually has: their own subscription, or a Team/Brokerage
 * subscription of a team they belong to (seat plans cover every active member).
 * Org rows that aren't seat plans never grant access to other members.
 */
export function bestPlan(own: SubscriptionRecord | null, orgSubs: SubscriptionRecord[] = [], now = Date.now()): PlanId {
  let best = effectivePlan(own, now);
  for (const s of orgSubs) {
    const p = effectivePlan(s, now);
    if (isSeatPlan(p) && RANK[p] > RANK[best]) best = p;
  }
  return best;
}

export const FEATURE_LABEL: Record<Feature, string> = {
  auto_match: "Auto-match shortlists",
  client_portal: "Client portal",
  hot_sheet: "MLS hot sheet",
  alerts: "Saved-search alerts",
  growth: "Growth tools (website widget, leads dashboard, builder inventory)",
  vastu_ready: "Vastu Ready advanced property screening",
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
  return sub.plan in RANK ? sub.plan : "free";
}

export function entitlements(sub: SubscriptionRecord | null, now = Date.now()): Feature[] {
  return PLAN_FEATURES[effectivePlan(sub, now)] ?? [];
}

export function planFeatures(plan: PlanId): Feature[] {
  return PLAN_FEATURES[plan] ?? [];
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
  { prefix: "/contacts", feature: "client_portal" },
  { prefix: "/tasks", feature: "client_portal" },
  { prefix: "/searches", feature: "auto_match" },
  { prefix: "/dashboard", feature: "client_portal" },
  { prefix: "/verify", feature: "client_portal" },
  { prefix: "/pipeline", feature: "client_portal" },
  { prefix: "/transactions", feature: "client_portal" },
  { prefix: "/growth", feature: "growth" },
  { prefix: "/vastu-ready", feature: "vastu_ready" },
  { prefix: "/api/vastu-ready", feature: "vastu_ready" },
  { prefix: "/builders", feature: "growth" },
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
export type PriceIds = Partial<Record<PaidPlanId, string>>;

export function planForPrice(priceId: string | null | undefined, prices: PriceIds): PaidPlanId | null {
  if (!priceId) return null;
  for (const plan of ["starter", "pro", "team", "brokerage"] as const) {
    if (prices[plan] && priceId === prices[plan]) return plan;
  }
  return null;
}

/** Where to send someone who hits a gated route. */
export function gateRedirect(pathname: string, feature: Feature, signedIn: boolean): string {
  const next = encodeURIComponent(pathname);
  return signedIn ? `/pricing?feature=${feature}&next=${next}` : `/sign-in?next=${next}`;
}
