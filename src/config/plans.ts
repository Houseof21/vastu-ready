import type { PlanId, Feature, PaidPlanId } from "@/domain/billing";
import { BROKERAGE_TIERS, SEAT_RULES, STARTER_ACTIVE_CLIENT_LIMIT, brokerageMonthly, isPurchasable, planFeatures } from "@/domain/billing";

/**
 * Plan catalog shown on /pricing. Customers are charged by the Stripe Price
 * objects behind STRIPE_PRICE_STARTER / _PRO / _TEAM / _BROKERAGE; keep the
 * display amounts here equal to those prices. Team is retired for new customers
 * (existing subscriptions keep working). Brokerage is a graduated per-seat price
 * (see BROKERAGE_TIERS in domain/billing).
 */
export type PlanDef = {
  id: PlanId;
  name: string;
  audience: string;
  /** Per month; per seat when `perSeat`. */
  monthlyPrice: number;
  /** Graduated per-seat tiers (Brokerage); monthlyPrice is then the first tier's rate. */
  tiers?: typeof BROKERAGE_TIERS;
  perSeat: boolean;
  minSeats: number;
  features: Feature[];
  highlights: string[];
};

const seat = (id: PaidPlanId) => ({ perSeat: SEAT_RULES[id].perSeat, minSeats: SEAT_RULES[id].minSeats });

export const FREE_PLAN: PlanDef = {
  id: "free",
  name: "Free",
  audience: "Buyers, and anyone invited by their agent",
  monthlyPrice: 0,
  perSeat: false,
  minSeats: 1,
  features: [],
  highlights: ["Discover feed and optional Vastu scoring", "Analyze any address", "Shared home-shopping workspace when your agent invites you"],
};

export const PAID_PLANS: PlanDef[] = [
  {
    id: "starter",
    name: "Starter",
    audience: "Agents getting started",
    monthlyPrice: 79,
    ...seat("starter"),
    features: planFeatures("starter"),
    highlights: [
      `Up to ${STARTER_ACTIVE_CLIENT_LIMIT} active clients`,
      "Shared workspaces with unlimited buyer invites",
      "Auto-match shortlists with optional Vastu facing",
      "MLS hot sheet, saved-search alerts and a public agent page",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    audience: "Busy individual agents",
    monthlyPrice: 149,
    ...seat("pro"),
    features: planFeatures("pro"),
    highlights: [
      "Everything in Starter",
      "Unlimited active clients",
      "Vastu Ready advanced multi-property screening and evidence review",
      "Website search widget and leads dashboard",
      "Builder inventory and new-construction matching",
    ],
  },
  {
    id: "team",
    name: "Team",
    audience: "Teams of 5 or more (no longer offered to new customers)",
    monthlyPrice: 129,
    ...seat("team"),
    features: planFeatures("team"),
    highlights: [
      "Everything in Pro for every seat",
      "Owner and admin controls, invite agents",
      "Shared team builder inventory",
      "Add or remove seats anytime",
    ],
  },
  {
    id: "brokerage",
    name: "Brokerage",
    audience: "Brokerages and teams, 1 to 100 agents",
    monthlyPrice: BROKERAGE_TIERS[0].perSeat,
    tiers: BROKERAGE_TIERS,
    ...seat("brokerage"),
    features: planFeatures("brokerage"),
    highlights: [
      "Everything in Pro for every agent",
      "Owner and admin controls, invite agents",
      "Shared team builder inventory",
      "Lower price per seat as you grow",
    ],
  },
];

export const PLANS: PlanDef[] = [FREE_PLAN, ...PAID_PLANS];
/** What the pricing page sells. Retired plans stay in PLANS so existing subscribers still see their plan. */
export const OFFERED_PLANS: PlanDef[] = PAID_PLANS.filter((p) => isPurchasable(p.id as PaidPlanId));

export function planDef(id: PlanId): PlanDef {
  return PLANS.find((p) => p.id === id) ?? FREE_PLAN;
}

/** Monthly total for a plan at a seat count; null when the count needs a custom quote. */
export function monthlyTotal(p: PlanDef, seats: number): number | null {
  if (p.tiers) return brokerageMonthly(Math.max(seats, p.minSeats));
  return p.perSeat ? p.monthlyPrice * Math.max(seats, p.minSeats) : p.monthlyPrice;
}
