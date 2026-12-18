import type { Cardinal8 } from "./types";
import type { Evidence, EvidenceMap, PrimaryLevel } from "./evidence";
import { unknownEvidence } from "./evidence";
import type { SearchCriteria } from "./criteria";
import { evaluateMatch, type MatchResult } from "./match";

/**
 * New construction: builder lots + floor plans. A plan's installed facing on a lot
 * is NOT assumed: lot frontage ≠ house facing, and plans can't be assumed
 * mirrorable/buildable on every lot. Facing is only known when the builder confirms
 * the plan/lot combination and orientation. Prices are itemized estimates with a
 * quote date, never a final price.
 */

export type BuilderPlan = {
  id: string;
  builder: string;
  name: string;
  basePrice: number;
  beds: number;
  baths: number;
  sqft: number;
  stories: number;
  primaryLevel: PrimaryLevel | null;
  bedroomsMain: number | null;
  garageSpaces: number;
};
export type BuilderLot = {
  id: string;
  community: string;
  city: string;
  lotNumber: string;
  premium: number;
  status: "available" | "reserved" | "sold";
  /** Direction the lot fronts the street (plat-derived) — NOT the house facing. */
  frontage: Cardinal8 | null;
};
export type Compatibility = {
  lotId: string;
  planId: string;
  /** Builder confirmed this plan can be built on this lot. */
  buildable: "confirmed" | "not_buildable" | "unknown";
  /** Builder-confirmed facing of the house as it would be installed. */
  installedFacing: Cardinal8 | null;
};
export type Inventory = { plans: BuilderPlan[]; lots: BuilderLot[]; compat: Compatibility[]; asOf: number; source: string; demo: boolean };

const rep = <T,>(v: T | null | undefined): Evidence<T> => (v == null ? unknownEvidence<T>() : { value: v, state: "reported", source: "builder", observedAt: null });

export type BuildOption = {
  lot: BuilderLot;
  plan: BuilderPlan;
  compat: Compatibility | null;
  priceEstimate: { base: number; lotPremium: number; total: number; asOf: number };
  match: MatchResult;
  notes: string[];
};

export function buildEvidence(lot: BuilderLot, plan: BuilderPlan, c: Compatibility | null, total: number): EvidenceMap {
  const u = <T,>() => unknownEvidence<T>();
  return {
    price: rep(total),
    city: rep(lot.city),
    zip: u(),
    area: rep(lot.community),
    beds: rep(plan.beds),
    baths: rep(plan.baths),
    fullBaths: u(),
    sqft: rep(plan.sqft),
    lotAcres: u(),
    yearBuilt: u(),
    stories: rep(plan.stories),
    primaryLevel: rep(plan.primaryLevel),
    bedroomsMain: rep(plan.bedroomsMain),
    bedroomsUpper: u(),
    bedroomsLower: u(),
    fullBathMain: u(),
    officeMain: u(),
    garageSpaces: rep(plan.garageSpaces),
    privatePool: u(),
    communityPool: u(),
    hoaMonthly: u(),
    stepFreeEntry: u(),
    newConstruction: rep(true),
    basement: u(),
    driveMinutes: u(),
    homeType: rep("single_family"),
    facing: c?.buildable === "confirmed" ? rep(c.installedFacing) : u(),
    entrance: u(),
  };
}

export function matchBuilds(criteria: SearchCriteria, inv: Inventory, now: number, staleAfterMs = 30 * 86_400_000): BuildOption[] {
  const out: BuildOption[] = [];
  for (const lot of inv.lots.filter((l) => l.status === "available")) {
    for (const plan of inv.plans) {
      const c = inv.compat.find((x) => x.lotId === lot.id && x.planId === plan.id) ?? null;
      if (c?.buildable === "not_buildable") continue;
      const total = plan.basePrice + lot.premium;
      const notes: string[] = [];
      if (!c || c.buildable === "unknown") notes.push("Builder hasn't confirmed this plan fits this lot.");
      if (c?.buildable === "confirmed" && !c.installedFacing) notes.push("Installed facing not confirmed by the builder.");
      if (lot.frontage) notes.push(`Lot fronts ${lot.frontage}; that isn't necessarily the direction the house will face.`);
      if (now - inv.asOf > staleAfterMs) notes.push("Inventory data is more than 30 days old — confirm availability.");
      const ev = buildEvidence(lot, plan, c, total);
      const m = evaluateMatch(criteria, ev, { now });
      // Unconfirmed buildability means it can never be a confirmed match.
      const match: MatchResult = (!c || c.buildable === "unknown") && m.bucket === "confirmed" ? { ...m, bucket: "potential" } : m;
      out.push({ lot, plan, compat: c, priceEstimate: { base: plan.basePrice, lotPremium: lot.premium, total, asOf: inv.asOf }, match, notes });
    }
  }
  const order = { confirmed: 0, potential: 1, fail: 2 } as const;
  return out.sort((a, b) => order[a.match.bucket] - order[b.match.bucket] || a.priceEstimate.total - b.priceEstimate.total || a.lot.id.localeCompare(b.lot.id) || a.plan.id.localeCompare(b.plan.id));
}
