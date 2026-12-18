import type { EvidenceMap } from "./evidence";
import type { CriterionRule, SearchCriteria } from "./criteria";
import { activeRules, describeRule, FIELD_BY_KEY } from "./criteria";
import { evaluateMatch } from "./match";

/**
 * Search-flexibility simulator. Runs BOUNDED, reversible what-if variants of a
 * profile against the same inventory snapshot and reports confirmed vs potential
 * deltas. It never mutates the profile — applying a scenario is an explicit user
 * action (and on a client profile, an approved revision). Neutral wording: a
 * larger budget is a scenario, not advice.
 */

export type Scenario = {
  id: string;
  label: string;
  /** The single criterion change. */
  change: string;
  criteria: SearchCriteria;
  confirmed: number;
  potential: number;
  gainConfirmed: number;
  gainTotal: number;
};

export type WhatIf = { baseline: { confirmed: number; potential: number }; scenarios: Scenario[]; snapshotAt: number };

function count(c: SearchCriteria, items: { ev: EvidenceMap; listedAt: number | null }[], now: number) {
  let confirmed = 0;
  let potential = 0;
  for (const it of items) {
    const b = evaluateMatch(c, it.ev, { now, listedAt: it.listedAt }).bucket;
    if (b === "confirmed") confirmed++;
    else if (b === "potential") potential++;
  }
  return { confirmed, potential };
}

function variants(rule: CriterionRule): { label: string; next: CriterionRule | null }[] {
  const def = FIELD_BY_KEY[rule.field];
  if (!def || rule.mode !== "required") return [];
  const out: { label: string; next: CriterionRule | null }[] = [];
  const t = rule.test;
  if (t.kind === "range") {
    if (t.max != null) {
      const steps = rule.field === "price" ? [1.05, 1.1] : rule.field === "driveMinutes" ? [1.25] : [1.2];
      for (const s of steps) {
        const v = def.integer ? Math.ceil(t.max * s) : Math.round(t.max * s);
        out.push({ label: `${def.label} up to ${rule.field === "price" ? `$${v.toLocaleString("en-US")}` : v}`, next: { ...rule, test: { ...t, max: v } } });
      }
    }
    if (t.min != null && t.min > 0) {
      const v = def.integer ? Math.max(0, t.min - 1) : Math.round(t.min * 0.85 * 100) / 100;
      out.push({ label: `${def.label} from ${v}`, next: { ...rule, test: { ...t, min: v } } });
    }
  } else if (t.kind === "oneOf" && def.options) {
    out.push({ label: `${def.label} as a preference, not a requirement`, next: { ...rule, mode: "preferred" } });
  } else if (t.kind === "bool") {
    out.push({ label: `${def.label} as a preference`, next: { ...rule, mode: "preferred" } });
  }
  return out;
}

export function simulateFlexibility(
  criteria: SearchCriteria,
  items: { ev: EvidenceMap; listedAt: number | null }[],
  now: number,
  maxScenarios = 8,
): WhatIf {
  const baseline = count(criteria, items, now);
  const scenarios: Scenario[] = [];
  for (const r of activeRules(criteria)) {
    for (const v of variants(r)) {
      const next: SearchCriteria = { ...criteria, rules: criteria.rules.map((x) => (x.id === r.id ? v.next! : x)) };
      const c = count(next, items, now);
      scenarios.push({
        id: `${r.id}:${v.label}`,
        label: v.label,
        change: `${describeRule(r)} → ${describeRule(v.next!)}`,
        criteria: next,
        ...c,
        gainConfirmed: c.confirmed - baseline.confirmed,
        gainTotal: c.confirmed + c.potential - (baseline.confirmed + baseline.potential),
      });
    }
  }
  if (criteria.activityWindowHours != null) {
    const next = { ...criteria, activityWindowHours: null };
    const c = count(next, items, now);
    scenarios.push({ id: "window", label: "Any listing date", change: `Listed in last ${criteria.activityWindowHours}h → any time`, criteria: next, ...c, gainConfirmed: c.confirmed - baseline.confirmed, gainTotal: c.confirmed + c.potential - (baseline.confirmed + baseline.potential) });
  }
  return {
    baseline,
    snapshotAt: now,
    scenarios: scenarios
      .filter((s) => s.gainTotal > 0)
      .sort((a, b) => b.gainConfirmed - a.gainConfirmed || b.gainTotal - a.gainTotal || a.id.localeCompare(b.id))
      .slice(0, maxScenarios),
  };
}
