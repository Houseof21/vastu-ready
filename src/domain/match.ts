import type { Evidence, EvidenceMap, FieldKey } from "./evidence";
import { isAccepted } from "./evidence";
import type { CriterionRule, RuleTest, SearchCriteria } from "./criteria";
import { activeRules, describeRule, FIELD_BY_KEY } from "./criteria";

/**
 * Evidence-aware matching — the single engine behind Discover, saved searches,
 * Hot Sheet client matches, reverse matching and alerts.
 *
 * Buckets:
 *  - confirmed  every Required rule satisfied by accepted (confirmed/reported)
 *               evidence and no hard Avoid present.
 *  - potential  nothing has FAILED on accepted evidence, but at least one
 *               Required/hard-Avoid rule is unknown, estimated or conflicting.
 *  - fail       accepted evidence fails a Required rule or hits a hard Avoid.
 *
 * Preferred rules never exclude. Preference score = earned weight / total
 * preferred weight, where unknown earns nothing — missing data can't inflate it.
 * Hard rules are never relaxed here; "near misses" are reported, not admitted.
 */

export type RuleOutcome = "pass" | "fail" | "unknown" | "unverified" | "conflict";
export type MatchBucket = "confirmed" | "potential" | "fail";

export type RuleResult = {
  ruleId: string;
  field: FieldKey;
  mode: CriterionRule["mode"];
  hard: boolean;
  outcome: RuleOutcome;
  label: string;
  /** Plain-language reason shown to users. */
  reason: string;
  evidence: Evidence<unknown>;
};

export type MatchResult = {
  bucket: MatchBucket;
  rules: RuleResult[];
  /** 0..100 over preferred rules, or null when there are none. */
  preferenceScore: number | null;
  /** Required/hard rules with accepted evidence ÷ all required/hard rules. */
  completeness: { known: number; total: number };
  failed: RuleResult[];
  unresolved: RuleResult[];
};

export type MatchContext = {
  now: number;
  /** When the listing was listed (ms) — for the activity window; null = unknown. */
  listedAt?: number | null;
};

function satisfies(test: RuleTest, value: unknown): boolean {
  if (test.kind === "bool") return value === true;
  if (test.kind === "range") {
    if (typeof value !== "number" || !Number.isFinite(value)) return false;
    if (test.min != null && value < test.min) return false;
    if (test.max != null && value > test.max) return false;
    return true;
  }
  const v = String(value).toLowerCase();
  return test.values.some((x) => x.toLowerCase() === v);
}

function fmt(field: FieldKey, v: unknown): string {
  if (v == null) return "unknown";
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (field === "price" && typeof v === "number") return `$${v.toLocaleString("en-US")}`;
  return String(v);
}

const STATE_WORD: Record<string, string> = {
  estimated: "estimated",
  conflicting: "sources disagree",
  unknown: "unknown",
};

function evaluateRule(rule: CriterionRule, e: Evidence<unknown>): RuleResult {
  const label = describeRule(rule);
  const hard = rule.mode === "required" || (rule.mode === "avoid" && rule.avoidHard !== false);
  const name = FIELD_BY_KEY[rule.field]?.label ?? rule.field;
  const base = { ruleId: rule.id, field: rule.field, mode: rule.mode, hard, label, evidence: e };
  const shown = fmt(rule.field, e.value);

  if (e.state === "conflicting")
    return { ...base, outcome: "conflict", reason: `${name}: sources disagree — needs verification.` };
  if (e.value == null || e.state === "unknown")
    return { ...base, outcome: "unknown", reason: `${name}: unknown — needs verification.` };

  const hit = satisfies(rule.test, e.value);
  if (!isAccepted(e)) {
    // Estimated evidence never satisfies or fails a rule on its own.
    return {
      ...base,
      outcome: "unverified",
      reason: `${name}: ${shown} (${STATE_WORD[e.state] ?? e.state}) — confirm before relying on it.`,
    };
  }
  if (rule.mode === "avoid") {
    return hit
      ? { ...base, outcome: "fail", reason: `${name}: ${shown} — excluded.` }
      : { ...base, outcome: "pass", reason: `${name}: ${shown}.` };
  }
  return hit
    ? { ...base, outcome: "pass", reason: `${name}: ${shown}.` }
    : { ...base, outcome: "fail", reason: `${name}: ${shown} — doesn't meet “${label}”.` };
}

export function evaluateMatch(criteria: SearchCriteria, evidence: EvidenceMap, ctx: MatchContext): MatchResult {
  const results: RuleResult[] = activeRules(criteria).map((r) =>
    evaluateRule(r, (evidence[r.field] as Evidence<unknown> | undefined) ?? { value: null, state: "unknown", source: "unknown", observedAt: null }),
  );

  // Listing-activity window behaves like a Required rule.
  if (criteria.activityWindowHours != null) {
    const hours = criteria.activityWindowHours;
    const listed = ctx.listedAt ?? null;
    const e: Evidence<unknown> = listed == null
      ? { value: null, state: "unknown", source: "unknown", observedAt: null }
      : { value: listed, state: "reported", source: "mls", observedAt: listed };
    const within = listed != null && ctx.now - listed <= hours * 3_600_000 && listed <= ctx.now;
    results.push({
      ruleId: "activity-window",
      field: "price",
      mode: "required",
      hard: true,
      outcome: listed == null ? "unknown" : within ? "pass" : "fail",
      label: `Listed in the last ${hours}h`,
      reason: listed == null ? "Listing date unknown." : within ? `Listed within ${hours}h.` : `Listed more than ${hours}h ago.`,
      evidence: e,
    });
  }

  const hardResults = results.filter((r) => r.hard);
  const failed = hardResults.filter((r) => r.outcome === "fail");
  const unresolved = hardResults.filter((r) => r.outcome !== "pass" && r.outcome !== "fail");
  const bucket: MatchBucket = failed.length ? "fail" : unresolved.length ? "potential" : "confirmed";

  // Preference score (preferred + soft avoid).
  const soft = results.filter((r) => !r.hard);
  let total = 0;
  let earned = 0;
  for (const r of soft) {
    const w = activeRules(criteria).find((x) => x.id === r.ruleId)?.weight ?? 3;
    total += w;
    if (r.outcome === "pass") earned += w; // soft-avoid "pass" = attribute absent (accepted)
  }

  return {
    bucket,
    rules: results,
    preferenceScore: total > 0 ? Math.round((earned / total) * 100) : null,
    completeness: { known: hardResults.filter((r) => r.outcome === "pass" || r.outcome === "fail").length, total: hardResults.length },
    failed,
    unresolved,
  };
}

/** Near miss: failed exactly one hard rule (shown separately, never admitted). */
export const isNearMiss = (m: MatchResult) => m.bucket === "fail" && m.failed.length === 1;

const BUCKET_ORDER: Record<MatchBucket, number> = { confirmed: 0, potential: 1, fail: 2 };

/** Deterministic ranking: bucket, then preference score, then fewer unknowns, then id. */
export function compareMatches<T extends { id: string; match: MatchResult }>(a: T, b: T): number {
  return (
    BUCKET_ORDER[a.match.bucket] - BUCKET_ORDER[b.match.bucket] ||
    (b.match.preferenceScore ?? -1) - (a.match.preferenceScore ?? -1) ||
    a.match.unresolved.length - b.match.unresolved.length ||
    a.id.localeCompare(b.id)
  );
}

export const BUCKET_LABEL: Record<MatchBucket, string> = {
  confirmed: "Confirmed match",
  potential: "Potential match — needs verification",
  fail: "Doesn't meet requirements",
};
