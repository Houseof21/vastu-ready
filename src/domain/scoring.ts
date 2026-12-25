import { analyzeVastu } from "./vastu/engine";
import { clamp } from "./directions";
import { fromVastuAttr, isAccepted, propertyEvidence, type Evidence } from "./evidence";
import type { Property } from "./property";
import {
  DEALBREAKER_LABEL,
  type BuyerProfile,
  type Dealbreaker,
  type Priority,
  type UserPreferences,
} from "./profile";
import type { VastuAnalysis } from "./types";
import { askingPrice } from "./money";

export const SCORING_VERSION = "scoring-1.1.0";

export type PropertyScores = {
  /** Only meaningful when vastuState isn't "insufficient_evidence". */
  vastu: number;
  vastuState?: import("./vastu/assessment").VastuState;
  /** null when no personal fact could be evaluated. */
  personalMatch: number | null;
  /** Share (0..1) of personal-fit weight that was actually evaluated. */
  personalCoverage?: number;
  /** null when there are no source-backed comparable sales. */
  value: number | null;
  /** Ranking aid over the parts that are available; read with `verdict`. */
  overall: number;
};

export type VerdictLevel = "strong_match" | "good_with_concerns" | "mixed" | "pass" | "needs_verification";

export type Verdict = {
  level: VerdictLevel;
  headline: string;
};

export type Violation = { dealbreaker: Dealbreaker; detail: string };

/** A stated hard requirement the home misses (not necessarily a dealbreaker). */
export type ConstraintKey =
  | "over_budget"
  | "over_commute"
  | "below_min_lot"
  | "below_min_beds"
  | "below_min_baths"
  | "below_min_sqft";
export type Constraint = { key: ConstraintKey; detail: string };

export const CONSTRAINT_LABEL: Record<ConstraintKey, string> = {
  over_budget: "Over budget",
  over_commute: "Commute too long",
  below_min_lot: "Lot below minimum",
  below_min_beds: "Too few beds",
  below_min_baths: "Too few baths",
  below_min_sqft: "Below minimum size",
};

export type PropertyAnalysis = {
  propertyId: string;
  scores: PropertyScores;
  verdict: Verdict;
  vastu: VastuAnalysis;
  /** null = not assessed (not enough facts, or no known conflict to fix). */
  correctabilityScore: number | null;
  violations: Violation[];
  /** Stated requirements that can't be checked yet (unknown facts). */
  unresolved?: string[];
  /** Stated requirements the home fails (caps it out of "Strong Match"). */
  constraints: Constraint[];
  createdAt: string;
  scoringVersion: string;
};

const round = (n: number) => Math.round(clamp(n));

// ---- Personal Match ---------------------------------------------------------

type Part = { weight: number; score: number | null };

/** Live sources leave numbers at 0 when missing; fictional demo homes are complete. */
function known(n: number, p: Property): number | null {
  return n > 0 || p.source === "mock" ? n : null;
}

function budgetFit(p: Property, b: BuyerProfile): number | null {
  const price = askingPrice(p);
  if (price == null) return null; // assessed value never stands in for a price
  if (price <= b.maxBudget) {
    if (b.minBudget != null && price < b.minBudget) return 86;
    return 100;
  }
  const over = (price - b.maxBudget) / b.maxBudget;
  return clamp(100 - over * 400);
}

function sizeFit(p: Property, b: BuyerProfile): number | null {
  const sub = (val: number | null, min: number) => (val == null ? null : val >= min ? 100 : clamp((val / min) * 100 - 15));
  const parts = [sub(known(p.beds, p), b.minBeds), sub(known(p.baths, p), b.minBaths), sub(known(p.sqft, p), b.minSqft)].filter(
    (x): x is number => x != null,
  );
  return parts.length ? parts.reduce((a, c) => a + c, 0) / parts.length : null;
}

function lotFit(p: Property, b: BuyerProfile): number | null {
  const lot = known(p.lotAcres, p);
  if (lot == null) return null;
  const pref = b.preferredLotAcres ?? b.minLotAcres;
  if (lot >= pref) return 100;
  if (lot >= b.minLotAcres) {
    const span = Math.max(0.0001, pref - b.minLotAcres);
    return clamp(78 + ((lot - b.minLotAcres) / span) * 22);
  }
  return clamp((lot / b.minLotAcres) * 78);
}

/** Match and report logic must use the same evidence acceptance rules. */
function accepted<T>(e: Evidence<T>): T | null {
  return isAccepted(e) ? e.value : null;
}

function commuteFit(p: Property, b: BuyerProfile): number | null {
  const drive = accepted(propertyEvidence(p).driveMinutes);
  if (drive == null || b.maxDriveMinutes <= 0) return null;
  if (drive <= b.maxDriveMinutes) {
    return clamp(88 + (1 - drive / b.maxDriveMinutes) * 12);
  }
  return clamp(88 - ((drive - b.maxDriveMinutes) / b.maxDriveMinutes) * 120);
}

/** Pool/garage/privacy flags on live feeds default to false/"none" when absent, so they only count where the source is trustworthy. */
function amenitiesKnown(p: Property): boolean {
  return p.source === "mock" || p.source === "manual" || p.source === "mls";
}

function lifestyleFit(p: Property, b: BuyerProfile): number | null {
  const parts: number[] = [];
  if (p.style) {
    parts.push(
      b.preferredStyles.some((s) => p.style.toLowerCase().includes(s.toLowerCase())) ? 100 : b.preferredStyles.length === 0 ? 85 : 70,
    );
  }
  if (p.source === "mock" || p.source === "mls" || p.source === "manual") {
    let constructionFit: number;
    if (b.constructionPref === "any") constructionFit = 90;
    else if (b.constructionPref === "new") constructionFit = p.newConstruction ? 100 : 66;
    else constructionFit = p.newConstruction ? 66 : 100;
    if (b.renovationTolerance === "high") constructionFit = Math.max(constructionFit, 82);
    parts.push(constructionFit);
  }
  if (amenitiesKnown(p)) {
    if (b.poolPreference === "any") parts.push(90);
    else if (b.poolPreference === "want") parts.push(p.pool ? 100 : 62);
    else parts.push(p.pool ? 58 : 100);

    parts.push(
      b.privacyImportance === "high"
        ? p.privacy === "high" ? 100 : p.privacy === "moderate" ? 72 : 45
        : b.privacyImportance === "moderate"
          ? p.privacy === "high" ? 96 : p.privacy === "moderate" ? 85 : 66
          : 90,
    );

    if (b.garagePref === "any" || b.garagePref === "none_needed") parts.push(90);
    else if (b.garagePref === "side_entry")
      parts.push(p.garageType === "side_entry" ? 100 : p.garageType === "front_entry" ? 68 : 60);
    else parts.push(p.garageType === "front_entry" ? 100 : 80);
  }
  return parts.length ? parts.reduce((a, c) => a + c, 0) / parts.length : null;
}

/**
 * Personal fit over the facts that are actually known. Unknown inputs are left
 * out (not scored as a pass or a fail); `coverage` says how much was evaluated.
 */
export function personalFit(p: Property, b: BuyerProfile): { score: number | null; coverage: number } {
  const parts: Part[] = [
    { weight: 0.22, score: budgetFit(p, b) },
    { weight: 0.18, score: sizeFit(p, b) },
    { weight: 0.18, score: lotFit(p, b) },
    { weight: 0.14, score: commuteFit(p, b) },
    { weight: 0.28, score: lifestyleFit(p, b) },
  ];
  const all = parts.reduce((a, c) => a + c.weight, 0);
  const evaluated = parts.filter((x) => x.score != null);
  const w = evaluated.reduce((a, c) => a + c.weight, 0);
  if (w === 0) return { score: null, coverage: 0 };
  const score = evaluated.reduce((a, c) => a + c.weight * (c.score as number), 0) / w;
  return { score: round(score), coverage: Math.round((w / all) * 100) / 100 };
}

/** Kept for existing callers; null when no personal fact is known. */
export function personalMatch(p: Property, b: BuyerProfile): number | null {
  return personalFit(p, b).score;
}

// ---- Value ------------------------------------------------------------------

/**
 * Value needs source-backed comparable sales. No comps → no value score
 * (never an assessed-value or sample-comp stand-in for a live home).
 */
export function valueScore(p: Property): number | null {
  const price = askingPrice(p);
  if (!p.comps || p.comps.length === 0 || price == null || !(p.estimatedValue > 0)) return null;
  const diff = (price - p.estimatedValue) / p.estimatedValue;
  let v = 82 - diff * 180;
  if (p.lotAcres >= 1) v += 3;
  return round(v);
}

// ---- Dealbreakers -----------------------------------------------------------

export function detectViolations(p: Property, prefs: UserPreferences): Violation[] {
  const out: Violation[] = [];
  // An estimated facing (GIS footprint, near a sector boundary, unconfirmed)
  // never triggers a dealbreaker; it's an unresolved requirement instead.
  const evidence = propertyEvidence(p);
  const facing = accepted(evidence.facing);
  const drive = accepted(evidence.driveMinutes);
  const baths = accepted(fromVastuAttr(p.vastu.bathroomZones)) ?? [];
  const road = accepted(fromVastuAttr(p.vastu.roadPosition));
  const brahm = accepted(fromVastuAttr(p.vastu.brahmasthan));

  for (const db of prefs.vastu.dealbreakers) {
    const add = (detail: string) => out.push({ dealbreaker: db, detail });
    switch (db) {
      case "poor_orientation":
        // Only flag when facing is confirmed (never penalize on unknown data).
        if (facing && prefs.vastu.acceptableFacings.length > 0 && !prefs.vastu.acceptableFacings.includes(facing))
          add(`Faces ${facing}, outside your acceptable orientations.`);
        break;
      case "over_budget": {
        const price = askingPrice(p);
        if (price != null && price > prefs.profile.maxBudget) add("Priced above your maximum budget.");
        break;
      }
      case "over_commute":
        if (drive != null && drive > prefs.profile.maxDriveMinutes)
          add("Commute exceeds your maximum.");
        break;
      case "below_min_lot":
        if (known(p.lotAcres, p) != null && p.lotAcres < prefs.profile.minLotAcres) add("Lot is below your minimum size.");
        break;
      case "bathroom_ne":
        if (baths.includes("NE")) add("A bathroom sits in the northeast.");
        break;
      case "brahmasthan_obstructed":
        if (brahm === "obstructed") add("The center of the home appears obstructed.");
        break;
      case "t_junction":
        if (road === "t_junction") add("The home sits at a T-junction.");
        break;
    }
  }
  return out;
}

/**
 * Stated requirements the home fails. A buyer's stated maximum/minimum is a real
 * constraint: exceeding it can't read as a "Strong Match" even if other scores
 * are high. These are softer than dealbreakers (which force a Pass) — they cap
 * the verdict and surface as visible flags. Something already caught as a
 * dealbreaker isn't repeated here.
 */
export function detectConstraints(p: Property, prefs: UserPreferences): Constraint[] {
  const b = prefs.profile;
  const dbs = new Set(prefs.vastu.dealbreakers);
  const out: Constraint[] = [];
  const price = askingPrice(p);
  const beds = known(p.beds, p);
  const baths = known(p.baths, p);
  const sqft = known(p.sqft, p);
  const lot = known(p.lotAcres, p);
  if (!dbs.has("over_budget") && price != null && price > b.maxBudget)
    out.push({ key: "over_budget", detail: `Priced ${pct(price, b.maxBudget)} over your ${usd(b.maxBudget)} max.` });
  const drive = accepted(propertyEvidence(p).driveMinutes);
  if (!dbs.has("over_commute") && drive != null && drive > b.maxDriveMinutes)
    out.push({ key: "over_commute", detail: `${drive}-min commute exceeds your ${b.maxDriveMinutes}-min limit.` });
  if (!dbs.has("below_min_lot") && lot != null && lot < b.minLotAcres)
    out.push({ key: "below_min_lot", detail: `${lot.toFixed(2)}-ac lot is under your ${b.minLotAcres}-ac minimum.` });
  if (beds != null && beds < b.minBeds) out.push({ key: "below_min_beds", detail: `${beds} beds is under your ${b.minBeds}-bed minimum.` });
  if (baths != null && baths < b.minBaths)
    out.push({ key: "below_min_baths", detail: `${baths} baths is under your ${b.minBaths}-bath minimum.` });
  if (sqft != null && sqft < b.minSqft)
    out.push({ key: "below_min_sqft", detail: `${sqft.toLocaleString()} sq ft is under your ${b.minSqft.toLocaleString()} minimum.` });
  return out;
}

/** Facing counts as a fact only when a person confirmed it, or a listing/demo record states it. */
export function facingAccepted(p: Property): boolean {
  return isAccepted(propertyEvidence(p).facing);
}

/** Stated requirements that can't be checked yet because the fact is unknown. */
export function unresolvedRequirements(p: Property, prefs: UserPreferences): string[] {
  const b = prefs.profile;
  const out: string[] = [];
  if (askingPrice(p) == null) out.push("Asking price");
  if (b.minBeds > 0 && known(p.beds, p) == null) out.push("Bedrooms");
  if (b.minBaths > 0 && known(p.baths, p) == null) out.push("Bathrooms");
  if (b.minSqft > 0 && known(p.sqft, p) == null) out.push("Square footage");
  if (b.minLotAcres > 0 && known(p.lotAcres, p) == null) out.push("Lot size");
  if (!isAccepted(propertyEvidence(p).driveMinutes)) out.push("Commute");
  if (prefs.vastu.dealbreakers.includes("poor_orientation") && prefs.vastu.acceptableFacings.length > 0 && !facingAccepted(p)) out.push("Facing (needs confirming)");
  if (prefs.vastu.dealbreakers.includes("bathroom_ne") && !isAccepted(fromVastuAttr(p.vastu.bathroomZones))) out.push("Bathroom zones (needs confirming)");
  if (prefs.vastu.dealbreakers.includes("brahmasthan_obstructed") && !isAccepted(fromVastuAttr(p.vastu.brahmasthan))) out.push("Center of home (needs confirming)");
  if (prefs.vastu.dealbreakers.includes("t_junction") && !isAccepted(fromVastuAttr(p.vastu.roadPosition))) out.push("Road position (needs confirming)");
  return out;
}

function usd(n: number): string {
  return `$${Math.round(n).toLocaleString()}`;
}
function pct(a: number, b: number): string {
  return `${Math.round(((a - b) / b) * 100)}%`;
}

/** Cap applied when a stated requirement is missed — keeps it out of "Strong". */
const CONSTRAINT_CAP = 84;

// ---- Overall (priority-weighted, dealbreaker-capped) ------------------------

function overallWeights(priorities: Priority[]): { vastu: number; personal: number; value: number } {
  const w = { vastu: 0.33, personal: 0.37, value: 0.3 };
  for (const pr of priorities) {
    if (pr === "orientation") w.vastu += 0.06;
    else if (pr === "value") w.value += 0.06;
    else w.personal += 0.035; // large_lot, privacy, commute, move_in_ready, renovation_upside
  }
  const sum = w.vastu + w.personal + w.value;
  return { vastu: w.vastu / sum, personal: w.personal / sum, value: w.value / sum };
}

export function overallScore(
  scores: Omit<PropertyScores, "overall">,
  profile: BuyerProfile,
  violations: Violation[],
  constraints: Constraint[] = [],
): number {
  const w = overallWeights(profile.priorities);
  // Only parts with evidence count. Insufficient Vastu evidence, an unknown
  // personal fit or a missing value basis shares its weight with the rest
  // instead of counting as a low (or neutral) score.
  const parts: [number | null, number][] = [
    [scores.vastuState === "insufficient_evidence" ? null : scores.vastu, w.vastu],
    [scores.personalMatch, w.personal],
    [scores.value, w.value],
  ];
  const avail = parts.filter((x): x is [number, number] => x[0] != null);
  const aw = avail.reduce((a, c) => a + c[1], 0);
  let overall = aw > 0 ? avail.reduce((a, c) => a + c[0] * c[1], 0) / aw : 0;
  // A missed stated requirement keeps it out of "Strong Match".
  if (constraints.length > 0) {
    overall = Math.min(overall, CONSTRAINT_CAP - (constraints.length - 1) * 5);
  }
  // A hard dealbreaker caps much harder (→ Pass).
  if (violations.length > 0) {
    overall = Math.min(overall, 54 - (violations.length - 1) * 4);
  }
  return round(overall);
}

function verdictFor(overall: number, violations: Violation[], constraints: Constraint[] = [], unresolved: string[] = [], anyScore = true): Verdict {
  // A hard dealbreaker is disqualifying by definition — the buyer told us so.
  if (violations.length > 0) {
    return { level: "pass", headline: "I'd Pass on This One" };
  }
  // Unknown facts are unresolved, not passes: with no confirmed failure, the
  // honest verdict is "check these first", never a confident match.
  if (constraints.length === 0 && (unresolved.length > 0 || !anyScore)) {
    return { level: "needs_verification", headline: `Potential Match — Check ${unresolved.slice(0, 3).join(", ").toLowerCase() || "key facts"} first` };
  }
  if (overall >= 85) return { level: "strong_match", headline: "Strong Match — I'd Tour This One" };
  if (overall >= 72) return { level: "good_with_concerns", headline: "Good Match — A Few Things to Verify" };
  if (overall >= 58) return { level: "mixed", headline: "Worth a Look — Notable Trade-offs" };
  return { level: "pass", headline: "I'd Pass on This One" };
}

// ---- Orchestrator -----------------------------------------------------------

export function analyzeProperty(
  p: Property,
  prefs: UserPreferences,
  createdAt: string,
): PropertyAnalysis {
  const vastu = analyzeVastu(p.vastu, prefs.vastu.strictness);
  const pf = personalFit(p, prefs.profile);
  const personal = pf.score;
  const value = valueScore(p);
  const violations = detectViolations(p, prefs);
  const constraints = detectConstraints(p, prefs);
  const unresolved = unresolvedRequirements(p, prefs);
  const overall = overallScore(
    { vastu: vastu.vastuScore, vastuState: vastu.assessment?.state, personalMatch: personal, value },
    prefs.profile,
    violations,
    constraints,
  );
  const anyScore = personal != null || value != null || vastu.assessment?.state !== "insufficient_evidence";
  const verdict = verdictFor(overall, violations, constraints, unresolved, anyScore);

  return {
    propertyId: p.id,
    scores: { vastu: vastu.vastuScore, vastuState: vastu.assessment?.state, personalMatch: personal, personalCoverage: pf.coverage, value, overall },
    verdict,
    vastu,
    correctabilityScore: vastu.correctabilityScore,
    violations,
    constraints,
    unresolved,
    createdAt,
    scoringVersion: SCORING_VERSION,
  };
}

export { DEALBREAKER_LABEL };
