import type { PlanId, Feature, PaidPlanId } from "@/domain/billing";
import { SEAT_RULES, STARTER_ACTIVE_CLIENT_LIMIT, planFeatures } from "@/domain/billing";

/**
 * Plan catalog shown on /pricing. Customers are charged by the Stripe Price
 * objects behind STRIPE_PRICE_STARTER / _PRO / _TEAM / _BROKERAGE; keep the
 * display amounts here equal to those prices. Team and Brokerage prices in
 * Stripe must be per-unit (per seat) recurring prices.
 */
export type PlanDef = {
  id: PlanId;
  name: string;
  audience: string;
  /** Per month; per seat when `perSeat`. */
  monthlyPrice: number;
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
      "Website search widget and leads dashboard",
      "Builder inventory and new-construction matching",
    ],
  },
  {
    id: "team",
    name: "Team",
    audience: "Teams of 5 or more",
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
    audience: "Offices of 25 or more agents",
    monthlyPrice: 99,
    ...seat("brokerage"),
    features: planFeatures("brokerage"),
    highlights: [
      "Everything in Team",
      "Lowest per-seat price",
      "Onboarding help for your office",
      "Priority support",
    ],
  },
];

export const PLANS: PlanDef[] = [FREE_PLAN, ...PAID_PLANS];

export function planDef(id: PlanId): PlanDef {
  return PLANS.find((p) => p.id === id) ?? FREE_PLAN;
}

/** Monthly total for a plan at a seat count. */
export function monthlyTotal(p: PlanDef, seats: number): number {
  return p.perSeat ? p.monthlyPrice * Math.max(seats, p.minSeats) : p.monthlyPrice;
}
