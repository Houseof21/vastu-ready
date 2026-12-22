import type { Cardinal8 } from "./types";
import type { CriterionRule, SearchCriteria } from "./criteria";
import { CRITERIA_SCHEMA_VERSION, describeRule } from "./criteria";

/**
 * Guided client intake (deterministic; no AI key required). Asks about PROPERTY
 * NEEDS only — never family status or other personal characteristics — and turns
 * answers into a draft profile plus a plain-English recap the buyer approves.
 */

export type Need = "required" | "preferred" | "no";

/** Ready / Renovation Potential / Custom Build: where a buyer is open to finding the home. */
export type OpportunityPaths = {
  ready: boolean;
  renovation: boolean;
  custom: boolean;
  /** Largest renovation the buyer would take on; null = not sure / not asked. */
  renovationScope: "cosmetic" | "kitchen_bath" | "layout" | "structural" | null;
};

export const RENOVATION_SCOPE_LABEL = {
  cosmetic: "Cosmetic only (paint, flooring, fixtures)",
  kitchen_bath: "Kitchen or bath remodel",
  layout: "Moderate layout changes",
  structural: "Structural changes or an addition",
} as const;

export type Construction = "either" | "new_preferred" | "new_only" | "resale_preferred" | "resale_only";
export const CONSTRUCTION_LABEL: Record<Construction, string> = {
  either: "Open to either",
  new_preferred: "Prefer new construction",
  new_only: "New construction only",
  resale_preferred: "Prefer an existing home",
  resale_only: "Existing homes only",
};

export type IntakeAnswers = {
  areas: string[];
  budgetMin?: number | null;
  budgetMax: number | null;
  bedsMin: number | null;
  bathsMin: number | null;
  timeframe: "asap" | "3_months" | "6_months" | "browsing" | null;
  primaryOnMain: "required" | "preferred" | "no";
  guestOnMain: "required" | "preferred" | "no";
  /** one = single story (ranch) required; two_plus = multi-level; either = no preference. */
  stories?: "one" | "two_plus" | "either";
  stepFree: "required" | "preferred" | "no";
  office: "required" | "preferred" | "no";
  garageMin: number | null;
  /** How firm the garage minimum is (default: must have, as before). */
  garageNeed?: Need;
  /** want = nice to have · avoid = rather not (lowers fit) · never = must not have (excluded). */
  pool: "want" | "avoid" | "never" | "either";
  construction?: Construction;
  /**
   * Building facing as an architectural preference, asked whether or not Vastu is on.
   * Empty = no preference.
   */
  facing?: { values: Cardinal8[]; need: Need };
  vastu: { enabled: boolean; facings: Cardinal8[]; strict: boolean };
  paths?: OpportunityPaths;
};

export const emptyPaths = (): OpportunityPaths => ({ ready: true, renovation: false, custom: false, renovationScope: null });

export const emptyIntake = (): IntakeAnswers => ({
  areas: [],
  budgetMax: null,
  bedsMin: null,
  bathsMin: null,
  timeframe: null,
  primaryOnMain: "no",
  guestOnMain: "no",
  stepFree: "no",
  office: "no",
  garageMin: null,
  garageNeed: "required",
  pool: "either",
  construction: "either",
  facing: { values: [], need: "no" },
  budgetMin: null,
  vastu: { enabled: false, facings: [], strict: false },
  paths: emptyPaths(),
});

export const TIMEFRAME_LABEL = { asap: "As soon as possible", "3_months": "Within 3 months", "6_months": "Within 6 months", browsing: "Just browsing" } as const;

export function intakeToCriteria(a: IntakeAnswers): { criteria: SearchCriteria; recap: string[] } {
  const rules: CriterionRule[] = [];
  const add = (r: Omit<CriterionRule, "id">) => rules.push({ ...r, id: `intake-${r.field}` } as CriterionRule);
  const areas = a.areas.map((x) => x.trim()).filter(Boolean).slice(0, 10);
  if (areas.length) add({ field: "city", mode: "required", test: { kind: "oneOf", values: areas } });
  const lo = a.budgetMin && a.budgetMin > 0 ? Math.round(a.budgetMin) : null;
  const hi = a.budgetMax && a.budgetMax > 0 ? Math.round(a.budgetMax) : null;
  if (lo != null || hi != null) add({ field: "price", mode: "required", test: { kind: "range", ...(lo != null ? { min: lo } : {}), ...(hi != null ? { max: hi } : {}) } });
  if (a.bedsMin && a.bedsMin > 0) add({ field: "beds", mode: "required", test: { kind: "range", min: Math.round(a.bedsMin) } });
  if (a.bathsMin && a.bathsMin > 0) add({ field: "baths", mode: "required", test: { kind: "range", min: a.bathsMin } });
  const ranch = a.stories === "one";
  if (ranch) add({ field: "stories", mode: "required", test: { kind: "range", max: 1 } });
  if (a.stories === "two_plus") add({ field: "stories", mode: "required", test: { kind: "range", min: 2 } });
  // On a one-story home every bedroom is on the main level, so those questions are skipped.
  if (!ranch && a.primaryOnMain !== "no") add({ field: "primaryLevel", mode: a.primaryOnMain, test: { kind: "oneOf", values: ["main"] } });
  if (!ranch && a.guestOnMain !== "no") {
    // A main-level guest room means 2 main-level bedrooms if the primary is also there, else 1.
    const n = a.primaryOnMain !== "no" ? 2 : 1;
    add({ field: "bedroomsMain", mode: a.guestOnMain, test: { kind: "range", min: n } });
  }
  if (a.stepFree !== "no") add({ field: "stepFreeEntry", mode: a.stepFree, test: { kind: "bool" } });
  if (a.office !== "no") add({ field: "officeMain", mode: a.office, test: { kind: "bool" } });
  if (a.garageMin && a.garageMin > 0 && a.garageNeed !== "no")
    add({ field: "garageSpaces", mode: a.garageNeed === "preferred" ? "preferred" : "required", test: { kind: "range", min: Math.round(a.garageMin) } });
  if (a.pool === "want") add({ field: "privatePool", mode: "preferred", test: { kind: "bool" } });
  if (a.pool === "avoid") add({ field: "privatePool", mode: "avoid", avoidHard: false, test: { kind: "bool" } });
  if (a.pool === "never") add({ field: "privatePool", mode: "avoid", test: { kind: "bool" } });
  switch (a.construction ?? "either") {
    case "new_only": add({ field: "newConstruction", mode: "required", test: { kind: "bool" } }); break;
    case "new_preferred": add({ field: "newConstruction", mode: "preferred", test: { kind: "bool" } }); break;
    case "resale_only": add({ field: "newConstruction", mode: "avoid", test: { kind: "bool" } }); break;
    case "resale_preferred": add({ field: "newConstruction", mode: "avoid", avoidHard: false, test: { kind: "bool" } }); break;
    default: break;
  }
  // Facing: the orientation question (asked with or without Vastu) wins; the older
  // Vastu-only facing answer is used when that's all there is.
  const facing = a.facing && a.facing.values.length && a.facing.need !== "no"
    ? { values: a.facing.values, mode: a.facing.need }
    : a.vastu.enabled && a.vastu.facings.length
      ? { values: a.vastu.facings, mode: a.vastu.strict ? ("required" as const) : ("preferred" as const) }
      : null;
  if (facing) add({ field: "facing", mode: facing.mode, test: { kind: "oneOf", values: facing.values } });

  const criteria: SearchCriteria = { schemaVersion: CRITERIA_SCHEMA_VERSION, vastuEnabled: a.vastu.enabled, rules, activityWindowHours: null };
  const lead = (r: CriterionRule) =>
    r.mode === "required" ? "Must have" : r.mode === "avoid" ? (r.avoidHard === false ? "Rather not" : "Must not have") : "Nice to have";
  const recap = rules.map((r) => `${lead(r)} — ${describeRule(r).replace(/^(Prefer |No: |Rather not: )/, "")}`);
  const p = a.paths;
  if (p) {
    const open = [p.ready && "Ready to move in", p.renovation && "Renovation Potential", p.custom && "Custom Build"].filter(Boolean);
    if (open.length) recap.push(`Open to — ${open.join(", ")} (how homes are grouped; never a substitute for a must-have)`);
    if (p.renovation && p.renovationScope) recap.push(`Largest renovation — ${RENOVATION_SCOPE_LABEL[p.renovationScope]}`);
  }
  if (a.timeframe) recap.push(`Timeline — ${TIMEFRAME_LABEL[a.timeframe]} (noted, not a filter)`);
  return { criteria, recap };
}
