import type { PlanId, Feature } from "@/domain/billing";

/**
 * Plan catalog shown on /pricing. Display prices here are PLACEHOLDERS — set the
 * real amounts in Stripe (the Price objects behind STRIPE_PRICE_PRO /
 * STRIPE_PRICE_TEAM are what customers are actually charged) and mirror them here.
 */
export type PlanDef = {
  id: PlanId;
  name: string;
  audience: string;
  monthlyPrice: number | null;
  features: Feature[];
  highlights: string[];
};

export const PLANS: PlanDef[] = [
  {
    id: "free",
    name: "Free",
    audience: "Buyers exploring Vastu-ready homes",
    monthlyPrice: 0,
    features: [],
    highlights: ["Discover feed + Vastu scoring", "Analyze any address", "Save and compare homes"],
  },
  {
    id: "pro",
    name: "Agent",
    audience: "Individual realtors",
    monthlyPrice: 49,
    features: ["auto_match", "client_portal", "hot_sheet", "alerts"],
    highlights: [
      "Per-client auto-match shortlists with Vastu facing",
      "Client portal: shared homes, tours, tasks",
      "MLS hot sheet",
      "Saved-search email alerts",
    ],
  },
  {
    id: "team",
    name: "Team",
    audience: "Teams and brokerages",
    monthlyPrice: 149,
    features: ["auto_match", "client_portal", "hot_sheet", "alerts"],
    highlights: ["Everything in Agent", "Built for multi-agent teams", "Priority support"],
  },
];

export function planDef(id: PlanId): PlanDef {
  return PLANS.find((p) => p.id === id) ?? PLANS[0];
}
