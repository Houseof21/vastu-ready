import type { EvidenceMap, FieldKey } from "./evidence";
import type { CriterionRule, SearchCriteria } from "./criteria";
import { activeRules, describeRule } from "./criteria";

/**
 * Buyer feedback → SUGGESTED criteria edits. Suggestions only ever ADD soft
 * preferences (never weaken or silently harden requirements); the agent/buyer
 * approves each one. Every suggestion cites how many reactions it's based on.
 */

export type PassReason = "too_small" | "layout" | "price" | "location" | "facing" | "pool" | "stairs" | "condition" | "other";

export const PASS_REASON_LABEL: Record<PassReason, string> = {
  too_small: "Too small",
  layout: "Layout / floor plan",
  price: "Price",
  location: "Location",
  facing: "Facing",
  pool: "Pool",
  stairs: "Too many stairs",
  condition: "Condition",
  other: "Other",
};

export type FeedbackItem = { propertyId: string; reaction: "love" | "like" | "pass"; reasons: PassReason[] };

export type Suggestion = { id: string; rule: CriterionRule; label: string; rationale: string; basedOn: number };

const MIN_SIGNAL = 2;

export function suggestFromFeedback(
  feedback: FeedbackItem[],
  evidenceFor: (id: string) => EvidenceMap | null,
  criteria: SearchCriteria,
): Suggestion[] {
  const has = (f: FieldKey) => activeRules(criteria).some((r) => r.field === f);
  const passes = feedback.filter((f) => f.reaction === "pass");
  const loved = feedback.filter((f) => f.reaction === "love" || f.reaction === "like");
  const withReason = (r: PassReason) => passes.filter((p) => p.reasons.includes(r));
  const val = <T,>(id: string, f: FieldKey) => {
    const e = evidenceFor(id)?.[f];
    return e && e.value != null && (e.state === "confirmed" || e.state === "reported") ? (e.value as T) : null;
  };
  const out: Suggestion[] = [];
  const push = (rule: Omit<CriterionRule, "id">, rationale: string, basedOn: number) => {
    const r = { ...rule, id: `sug-${rule.field}` } as CriterionRule;
    out.push({ id: r.id, rule: r, label: describeRule(r), rationale, basedOn });
  };

  const pool = withReason("pool").filter((p) => val<boolean>(p.propertyId, "privatePool") === true);
  if (pool.length >= MIN_SIGNAL && !has("privatePool"))
    push({ field: "privatePool", mode: "avoid", avoidHard: false, weight: 3, test: { kind: "bool" } }, `Passed on ${pool.length} homes with a private pool, citing the pool.`, pool.length);

  const stairs = withReason("stairs");
  if (stairs.length >= MIN_SIGNAL && !has("stepFreeEntry") && !has("stories"))
    push({ field: "stepFreeEntry", mode: "preferred", weight: 4, test: { kind: "bool" } }, `Mentioned stairs on ${stairs.length} passed homes.`, stairs.length);

  const small = withReason("too_small");
  const lovedSqft = loved.map((l) => val<number>(l.propertyId, "sqft")).filter((n): n is number => n != null).sort((a, b) => a - b);
  if (small.length >= MIN_SIGNAL && !has("sqft") && lovedSqft.length) {
    const min = Math.round(lovedSqft[0] / 100) * 100;
    push({ field: "sqft", mode: "preferred", weight: 3, test: { kind: "range", min } }, `Passed on ${small.length} homes as too small; the smallest home they liked is about ${min.toLocaleString("en-US")} sq ft.`, small.length);
  }

  const layout = withReason("layout");
  const lovedMain = loved.filter((l) => val<string>(l.propertyId, "primaryLevel") === "main").length;
  if (layout.length >= MIN_SIGNAL && lovedMain >= 1 && !has("primaryLevel"))
    push({ field: "primaryLevel", mode: "preferred", weight: 3, test: { kind: "oneOf", values: ["main"] } }, `Passed on ${layout.length} homes over layout; ${lovedMain} liked home(s) have the primary on the main level.`, layout.length + lovedMain);

  const facing = withReason("facing");
  const lovedFacings = [...new Set(loved.map((l) => val<string>(l.propertyId, "facing")).filter((x): x is string => !!x))];
  if (criteria.vastuEnabled && facing.length >= MIN_SIGNAL && lovedFacings.length && !has("facing"))
    push({ field: "facing", mode: "preferred", weight: 3, test: { kind: "oneOf", values: lovedFacings } }, `Passed on ${facing.length} homes over facing; liked homes face ${lovedFacings.join("/")}.`, facing.length);

  return out;
}
