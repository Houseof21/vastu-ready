import type { Cardinal8 } from "./types";
import type { CriterionRule, SearchCriteria } from "./criteria";
import { CRITERIA_SCHEMA_VERSION, describeRule } from "./criteria";

/**
 * Guided client intake (deterministic; no AI key required). Asks about PROPERTY
 * NEEDS only — never family status or other personal characteristics — and turns
 * answers into a draft profile plus a plain-English recap the buyer approves.
 */

export type IntakeAnswers = {
  areas: string[];
  budgetMax: number | null;
  bedsMin: number | null;
  bathsMin: number | null;
  timeframe: "asap" | "3_months" | "6_months" | "browsing" | null;
  primaryOnMain: "required" | "preferred" | "no";
  guestOnMain: "required" | "preferred" | "no";
  stepFree: "required" | "preferred" | "no";
  office: "required" | "preferred" | "no";
  garageMin: number | null;
  pool: "want" | "avoid" | "either";
  vastu: { enabled: boolean; facings: Cardinal8[]; strict: boolean };
};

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
  pool: "either",
  vastu: { enabled: false, facings: [], strict: false },
});

export const TIMEFRAME_LABEL = { asap: "As soon as possible", "3_months": "Within 3 months", "6_months": "Within 6 months", browsing: "Just browsing" } as const;

export function intakeToCriteria(a: IntakeAnswers): { criteria: SearchCriteria; recap: string[] } {
  const rules: CriterionRule[] = [];
  const add = (r: Omit<CriterionRule, "id">) => rules.push({ ...r, id: `intake-${r.field}` } as CriterionRule);
  const areas = a.areas.map((x) => x.trim()).filter(Boolean).slice(0, 10);
  if (areas.length) add({ field: "city", mode: "required", test: { kind: "oneOf", values: areas } });
  if (a.budgetMax && a.budgetMax > 0) add({ field: "price", mode: "required", test: { kind: "range", max: Math.round(a.budgetMax) } });
  if (a.bedsMin && a.bedsMin > 0) add({ field: "beds", mode: "required", test: { kind: "range", min: Math.round(a.bedsMin) } });
  if (a.bathsMin && a.bathsMin > 0) add({ field: "baths", mode: "required", test: { kind: "range", min: a.bathsMin } });
  if (a.primaryOnMain !== "no") add({ field: "primaryLevel", mode: a.primaryOnMain, test: { kind: "oneOf", values: ["main"] } });
  if (a.guestOnMain !== "no") {
    // A main-level guest room means 2 main-level bedrooms if the primary is also there, else 1.
    const n = a.primaryOnMain !== "no" ? 2 : 1;
    add({ field: "bedroomsMain", mode: a.guestOnMain, test: { kind: "range", min: n } });
  }
  if (a.stepFree !== "no") add({ field: "stepFreeEntry", mode: a.stepFree, test: { kind: "bool" } });
  if (a.office !== "no") add({ field: "officeMain", mode: a.office, test: { kind: "bool" } });
  if (a.garageMin && a.garageMin > 0) add({ field: "garageSpaces", mode: "required", test: { kind: "range", min: Math.round(a.garageMin) } });
  if (a.pool === "want") add({ field: "privatePool", mode: "preferred", test: { kind: "bool" } });
  if (a.pool === "avoid") add({ field: "privatePool", mode: "avoid", test: { kind: "bool" } });
  if (a.vastu.enabled && a.vastu.facings.length)
    add({ field: "facing", mode: a.vastu.strict ? "required" : "preferred", test: { kind: "oneOf", values: a.vastu.facings } });

  const criteria: SearchCriteria = { schemaVersion: CRITERIA_SCHEMA_VERSION, vastuEnabled: a.vastu.enabled, rules, activityWindowHours: null };
  const recap = rules.map((r) => `${r.mode === "required" ? "Must have" : r.mode === "avoid" ? "Avoid" : "Nice to have"} — ${describeRule(r).replace(/^(Prefer |No: |Rather not: )/, "")}`);
  if (a.timeframe) recap.push(`Timeline — ${TIMEFRAME_LABEL[a.timeframe]} (noted, not a filter)`);
  return { criteria, recap };
}
