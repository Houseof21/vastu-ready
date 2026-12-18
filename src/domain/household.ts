import type { EvidenceMap, FieldKey } from "./evidence";
import type { CriterionRule, SearchCriteria } from "./criteria";
import { activeRules, CRITERIA_SCHEMA_VERSION, FIELD_BY_KEY } from "./criteria";
import { evaluateMatch, type MatchBucket } from "./match";

/**
 * Household (co-buyer) profiles. Each member keeps their own preferences; the
 * household agrees on ONE shared set of hard rules. Conflicting hard rules must be
 * resolved explicitly before a joint "confirmed" match exists. A joint preference
 * score is disclosed as the simple average of members' scores and can never hide
 * an agreed exclusion.
 */

export type HouseholdMember = {
  id: string;
  name: string;
  criteria: SearchCriteria;
  /** Whether the agent may see this member's individual preferences (else summary only). */
  shareWithAgent: boolean;
};

export type Household = {
  members: HouseholdMember[];
  /** Agreed shared requirements; null until the household approves a version. */
  agreed: SearchCriteria | null;
  agreedAt: number | null;
};

export type HouseholdConflict = { field: FieldKey; message: string; memberIds: string[] };

const hard = (r: CriterionRule) => r.mode === "required" || (r.mode === "avoid" && r.avoidHard !== false);

export function detectHouseholdConflicts(members: HouseholdMember[]): HouseholdConflict[] {
  const out: HouseholdConflict[] = [];
  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      const A = members[i];
      const B = members[j];
      for (const a of activeRules(A.criteria).filter(hard)) {
        for (const b of activeRules(B.criteria).filter(hard)) {
          if (a.field !== b.field) continue;
          const label = FIELD_BY_KEY[a.field]?.label ?? a.field;
          const ids = [A.id, B.id];
          if (a.test.kind === "bool" && b.test.kind === "bool" && a.mode !== b.mode) {
            const req = a.mode === "required" ? A : B;
            const avo = a.mode === "required" ? B : A;
            out.push({ field: a.field, memberIds: ids, message: `${req.name} requires “${label}” but ${avo.name} excludes it.` });
          } else if (a.test.kind === "oneOf" && b.test.kind === "oneOf" && a.mode === "required" && b.mode === "required") {
            const overlap = a.test.values.filter((v) => (b.test as { values: string[] }).values.includes(v));
            if (!overlap.length) out.push({ field: a.field, memberIds: ids, message: `${A.name} and ${B.name} have no ${label.toLowerCase()} in common.` });
          } else if (a.test.kind === "range" && b.test.kind === "range" && a.mode === "required" && b.mode === "required") {
            const lo = Math.max(a.test.min ?? -Infinity, b.test.min ?? -Infinity);
            const hi = Math.min(a.test.max ?? Infinity, b.test.max ?? Infinity);
            if (lo > hi) out.push({ field: a.field, memberIds: ids, message: `${A.name}'s and ${B.name}'s ${label.toLowerCase()} ranges don't overlap.` });
          }
        }
      }
    }
  }
  return out;
}

/**
 * Propose (not apply) an agreed profile: the strictest combination of members'
 * hard rules on fields WITHOUT conflicts, plus everyone's preferences. Conflicting
 * fields are left out and returned for explicit resolution.
 */
export function proposeAgreed(members: HouseholdMember[]): { criteria: SearchCriteria; unresolved: HouseholdConflict[] } {
  const conflicts = detectHouseholdConflicts(members);
  const blocked = new Set(conflicts.map((c) => c.field));
  const rules: CriterionRule[] = [];
  const byField = new Map<string, CriterionRule[]>();
  for (const m of members) for (const r of activeRules(m.criteria)) {
    const k = `${r.field}|${hard(r) ? r.mode : "soft"}`;
    byField.set(k, [...(byField.get(k) ?? []), r]);
  }
  for (const [k, rs] of byField) {
    const [field, mode] = k.split("|") as [FieldKey, string];
    if (mode !== "soft" && blocked.has(field)) continue;
    const first = rs[0];
    if (mode === "required" && first.test.kind === "range") {
      const min = Math.max(...rs.map((r) => (r.test.kind === "range" ? (r.test.min ?? -Infinity) : -Infinity)));
      const max = Math.min(...rs.map((r) => (r.test.kind === "range" ? (r.test.max ?? Infinity) : Infinity)));
      rules.push({ ...first, id: `hh-${field}-req`, test: { kind: "range", min: Number.isFinite(min) ? min : null, max: Number.isFinite(max) ? max : null } });
    } else if (mode === "required" && first.test.kind === "oneOf") {
      const sets = rs.map((r) => (r.test.kind === "oneOf" ? r.test.values : []));
      const inter = sets.reduce((acc, s) => acc.filter((v) => s.includes(v)));
      rules.push({ ...first, id: `hh-${field}-req`, test: { kind: "oneOf", values: inter } });
    } else {
      rules.push({ ...first, id: `hh-${field}-${mode}` });
    }
  }
  return {
    criteria: {
      schemaVersion: CRITERIA_SCHEMA_VERSION,
      vastuEnabled: members.some((m) => m.criteria.vastuEnabled),
      rules,
      activityWindowHours: null,
    },
    unresolved: conflicts,
  };
}

export type JointResult = {
  bucket: MatchBucket | "needs_agreement";
  perMember: { memberId: string; name: string; preferenceScore: number | null; bucket: MatchBucket }[];
  /** Simple average of available member preference scores (disclosed rule). */
  jointPreference: number | null;
};

export function evaluateHousehold(h: Household, ev: EvidenceMap, ctx: { now: number; listedAt?: number | null }): JointResult {
  const perMember = h.members.map((m) => {
    const r = evaluateMatch(m.criteria, ev, ctx);
    return { memberId: m.id, name: m.name, preferenceScore: r.preferenceScore, bucket: r.bucket };
  });
  const scores = perMember.map((p) => p.preferenceScore).filter((s): s is number => s != null);
  const jointPreference = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  if (!h.agreed) return { bucket: "needs_agreement", perMember, jointPreference };
  // The agreed hard rules decide; an average can never override an exclusion.
  return { bucket: evaluateMatch(h.agreed, ev, ctx).bucket, perMember, jointPreference };
}
