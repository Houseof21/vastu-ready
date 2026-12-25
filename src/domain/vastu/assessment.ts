/**
 * Honest Vastu assessment (pure, deterministic, tested).
 *
 * The score is only an ALIGNMENT within one named, versioned rule pack — never a
 * universal or certified measure. Three numbers are kept apart:
 *
 *   alignment  = 100 × Σ(weight × credit) / Σ(weight evaluated)      (known rules only)
 *   coverage   = Σ(weight evaluated) / Σ(weight applicable)
 *   confidence = how much of the evaluated weight rests on confirmed evidence
 *
 * Unknown inputs add NO credit and no invented failure; they lower coverage. Below
 * the minimum coverage, or when a critical input (the home's facing) is unknown,
 * the state is "insufficient_evidence" and no score is shown. While the rule pack
 * hasn't been reviewed by a practitioner, every score is labelled "provisional".
 */

export type RulePackStatus = "research_only" | "draft" | "practitioner_review" | "validated" | "enabled" | "retired";

export type RulePackMeta = {
  id: string;
  version: string;
  status: RulePackStatus;
  /** Named practitioner(s) who reviewed this version — null until a real review happened. */
  reviewedBy: string | null;
  reviewedAt: string | null;
  /** Minimum coverage before any score is shown (versioned with the pack). */
  minCoverage: number;
  description: string;
};

/**
 * The existing scoring tables, preserved unchanged as an auditable version. They
 * were written in-house and have NOT been reviewed by a Vastu practitioner.
 */
export const BALANCED_PACK: RulePackMeta = {
  id: "vastu-ready-balanced",
  version: "1.0",
  status: "draft",
  reviewedBy: null,
  reviewedAt: null,
  minCoverage: 0.5,
  description:
    "In-house balanced methodology: facing/entrance favorability, lot shape and openness, and room placement by zone. Not yet reviewed by a Vastu practitioner.",
};

export type EvidenceLevel = "confirmed" | "estimated" | "reported" | "unknown";

export type RuleInput = {
  key: string;
  label: string;
  weight: number;
  critical: boolean;
  /** 0..1 share of this rule's inputs that are known (e.g. 2 of 3 lot facts → 0.667). */
  known: number;
  /** 0..100 credit from the pack's table, only meaningful when known > 0. */
  credit: number;
  evidence: EvidenceLevel;
  /** How a person could fill the gap. */
  howToVerify: string;
};

export type RuleOutcome = "aligned" | "partly_aligned" | "consideration" | "unknown";

export type RuleResult = RuleInput & { outcome: RuleOutcome; evaluatedWeight: number };

export type VastuState = "assessed" | "provisional" | "insufficient_evidence";

export type VastuAssessment = {
  pack: RulePackMeta;
  state: VastuState;
  /** null when insufficient evidence. Rounded to a whole number: no false precision. */
  alignment: number | null;
  coverage: number;
  confidence: "high" | "medium" | "low" | "none";
  /** Share of evaluated weight by evidence level. */
  evidenceMix: { confirmed: number; estimated: number; reported: number };
  rules: RuleResult[];
  missingCritical: string[];
  nextSteps: string[];
  /** Plain-language label for the UI. */
  label: string;
};

function outcomeFor(r: RuleInput): RuleOutcome {
  if (r.known <= 0) return "unknown";
  if (r.credit >= 80) return "aligned";
  if (r.credit >= 65) return "partly_aligned";
  return "consideration";
}

export function assessVastu(inputs: RuleInput[], pack: RulePackMeta = BALANCED_PACK): VastuAssessment {
  const rules: RuleResult[] = inputs.map((r) => ({
    ...r,
    known: Math.max(0, Math.min(1, r.known)),
    outcome: outcomeFor(r),
    evaluatedWeight: r.weight * Math.max(0, Math.min(1, r.known)),
  }));
  const applicable = rules.reduce((s, r) => s + r.weight, 0);
  const evaluated = rules.reduce((s, r) => s + r.evaluatedWeight, 0);
  const coverage = applicable > 0 ? evaluated / applicable : 0;
  const credit = rules.reduce((s, r) => s + r.evaluatedWeight * (r.credit / 100), 0);

  const mix = { confirmed: 0, estimated: 0, reported: 0 };
  for (const r of rules) if (r.evaluatedWeight > 0 && r.evidence !== "unknown") mix[r.evidence] += r.evaluatedWeight;
  if (evaluated > 0) {
    mix.confirmed = Math.round((mix.confirmed / evaluated) * 100) / 100;
    mix.estimated = Math.round((mix.estimated / evaluated) * 100) / 100;
    mix.reported = Math.round((mix.reported / evaluated) * 100) / 100;
  }

  const missingCritical = rules.filter((r) => r.critical && r.known <= 0).map((r) => r.label);
  const insufficient = evaluated <= 0 || coverage < pack.minCoverage || missingCritical.length > 0;
  const validated = pack.status === "validated" || pack.status === "enabled";
  const state: VastuState = insufficient ? "insufficient_evidence" : validated ? "assessed" : "provisional";
  const alignment = insufficient ? null : Math.round((100 * credit) / evaluated);

  const confidence: VastuAssessment["confidence"] =
    evaluated <= 0 ? "none" : mix.confirmed >= 0.8 && coverage >= 0.8 ? "high" : mix.confirmed + mix.estimated >= 0.6 && coverage >= 0.6 ? "medium" : "low";

  const nextSteps = rules
    .filter((r) => r.known < 1 || r.evidence === "estimated")
    .sort((a, b) => Number(b.critical) - Number(a.critical) || b.weight - a.weight)
    .slice(0, 4)
    .map((r) => r.howToVerify);

  const label =
    state === "insufficient_evidence"
      ? "Not enough data for a Vastu score"
      : state === "provisional"
        ? `Provisional · ${Math.round(coverage * 100)}% of factors known`
        : `${Math.round(coverage * 100)}% of factors known`;

  return {
    pack,
    state,
    alignment,
    coverage: Math.round(coverage * 1000) / 1000,
    confidence,
    evidenceMix: mix,
    rules,
    missingCritical,
    nextSteps,
    label,
  };
}
