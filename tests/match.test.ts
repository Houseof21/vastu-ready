import { describe, it, expect } from "vitest";
import { evaluateMatch, isNearMiss } from "@/domain/match";
import { ev, unknownEvidence, resolveEvidence, propertyEvidence, type EvidenceMap, type FieldKey } from "@/domain/evidence";
import { emptyCriteria, validateCriteria, criteriaFromLegacy, sanitizeCriteria, type CriterionRule, type SearchCriteria } from "@/domain/criteria";
import { emptySavedSearch } from "@/domain/search";
import { DEMO_PROPERTIES } from "@/data/demo";

const NOW = Date.UTC(2026, 11, 18, 15);
const H = 3_600_000;

function evidence(over: Partial<Record<FieldKey, ReturnType<typeof ev>>> = {}): EvidenceMap {
  const keys: FieldKey[] = ["price","city","zip","area","beds","baths","fullBaths","sqft","lotAcres","yearBuilt","stories","primaryLevel","bedroomsMain","bedroomsUpper","bedroomsLower","fullBathMain","officeMain","garageSpaces","privatePool","communityPool","hoaMonthly","stepFreeEntry","newConstruction","basement","driveMinutes","homeType","facing","entrance"];
  const m = Object.fromEntries(keys.map((k) => [k, unknownEvidence()])) as unknown as EvidenceMap;
  return Object.assign(m, over);
}
const mls = <T,>(v: T) => ev(v, "reported", "mls");
let i = 0;
const rule = (field: FieldKey, mode: CriterionRule["mode"], test: CriterionRule["test"], extra: Partial<CriterionRule> = {}): CriterionRule => ({ id: `r${i++}`, field, mode, test, ...extra });
const crit = (rules: CriterionRule[], o: Partial<SearchCriteria> = {}): SearchCriteria => ({ ...emptyCriteria(), rules, ...o });

describe("AT-4 facing OR + budget + beds + 48h window", () => {
  const c = crit(
    [
      rule("facing", "required", { kind: "oneOf", values: ["E", "N"] }),
      rule("price", "required", { kind: "range", max: 850_000 }),
      rule("beds", "required", { kind: "range", min: 4 }),
    ],
    { vastuEnabled: true, activityWindowHours: 48 },
  );
  const base = { price: mls(799_000), beds: mls(4) };
  it("confirmed when facing is confirmed East and listed within 48h", () => {
    const r = evaluateMatch(c, evidence({ ...base, facing: ev("E", "confirmed", "agent") }), { now: NOW, listedAt: NOW - 10 * H });
    expect(r.bucket).toBe("confirmed");
  });
  it("unknown facing is a potential match, not confirmed", () => {
    expect(evaluateMatch(c, evidence(base), { now: NOW, listedAt: NOW - 10 * H }).bucket).toBe("potential");
  });
  it("estimated facing never confirms — even when it agrees", () => {
    const r = evaluateMatch(c, evidence({ ...base, facing: ev("E", "estimated", "gis") }), { now: NOW, listedAt: NOW - H });
    expect(r.bucket).toBe("potential");
    expect(r.unresolved[0].outcome).toBe("unverified");
  });
  it("confirmed West is excluded with an explicit reason", () => {
    const r = evaluateMatch(c, evidence({ ...base, facing: ev("W", "confirmed", "agent") }), { now: NOW, listedAt: NOW - H });
    expect(r.bucket).toBe("fail");
    expect(r.failed[0].reason).toMatch(/Home facing: W/);
  });
  it("listed outside the 48h window fails", () => {
    const r = evaluateMatch(c, evidence({ ...base, facing: ev("N", "confirmed", "agent") }), { now: NOW, listedAt: NOW - 72 * H });
    expect(r.bucket).toBe("fail");
  });
  it("facing is an orientation requirement that still applies with Vastu off", () => {
    // Owner brief (consolidated upgrade): building facing / entrance are direct
    // architectural criteria, independent of the optional Vastu tools.
    const conv = { ...c, vastuEnabled: false };
    const r = evaluateMatch(conv, evidence({ ...base, facing: ev("W", "confirmed", "agent") }), { now: NOW, listedAt: NOW - H });
    expect(r.bucket).toBe("fail");
    expect(r.rules.find((x) => x.field === "facing")?.outcome).toBe("fail");
    const ok = evaluateMatch(conv, evidence({ ...base, facing: ev("N", "confirmed", "agent") }), { now: NOW, listedAt: NOW - H });
    expect(ok.bucket).toBe("confirmed");
  });
});

describe("AT-5 floor-by-floor bedrooms", () => {
  const c = crit([
    rule("beds", "required", { kind: "range", min: 4 }),
    rule("bedroomsMain", "required", { kind: "range", min: 2 }),
    rule("primaryLevel", "required", { kind: "oneOf", values: ["main"] }),
  ]);
  it("main primary + main guest qualifies", () => {
    const r = evaluateMatch(c, evidence({ beds: mls(5), bedroomsMain: mls(2), primaryLevel: mls("main") }), { now: NOW });
    expect(r.bucket).toBe("confirmed");
  });
  it("only one main-level bedroom fails", () => {
    expect(evaluateMatch(c, evidence({ beds: mls(5), bedroomsMain: mls(1), primaryLevel: mls("main") }), { now: NOW }).bucket).toBe("fail");
  });
  it("unknown level counts stay potential; total beds alone can't prove level counts", () => {
    const r = evaluateMatch(c, evidence({ beds: mls(6) }), { now: NOW });
    expect(r.bucket).toBe("potential");
    expect(r.unresolved.map((x) => x.field).sort()).toEqual(["bedroomsMain", "primaryLevel"]);
  });
  it("two main beds with an upstairs primary fails only when primary-on-main is required", () => {
    const e = evidence({ beds: mls(4), bedroomsMain: mls(2), primaryLevel: mls("upper") });
    expect(evaluateMatch(c, e, { now: NOW }).bucket).toBe("fail");
    const noPrimaryRule = crit(c.rules.filter((r) => r.field !== "primaryLevel"));
    expect(evaluateMatch(noPrimaryRule, e, { now: NOW }).bucket).toBe("confirmed");
  });
});

describe("AT-6 normalized features, avoid + unknown", () => {
  const c = crit([
    rule("fullBathMain", "required", { kind: "bool" }),
    rule("garageSpaces", "required", { kind: "range", min: 3 }),
    rule("privatePool", "avoid", { kind: "bool" }),
  ]);
  it("all evidence present and acceptable → confirmed", () => {
    expect(evaluateMatch(c, evidence({ fullBathMain: mls(true), garageSpaces: mls(3), privatePool: mls(false) }), { now: NOW }).bucket).toBe("confirmed");
  });
  it("confirmed private pool is excluded", () => {
    expect(evaluateMatch(c, evidence({ fullBathMain: mls(true), garageSpaces: mls(3), privatePool: mls(true) }), { now: NOW }).bucket).toBe("fail");
  });
  it("unknown avoid criterion stays unresolved", () => {
    const r = evaluateMatch(c, evidence({ fullBathMain: mls(true), garageSpaces: mls(4) }), { now: NOW });
    expect(r.bucket).toBe("potential");
    expect(r.unresolved[0].field).toBe("privatePool");
  });
  it("exact-value range works", () => {
    const exact = crit([rule("beds", "required", { kind: "range", min: 3, max: 3 })]);
    expect(evaluateMatch(exact, evidence({ beds: mls(3) }), { now: NOW }).bucket).toBe("confirmed");
    expect(evaluateMatch(exact, evidence({ beds: mls(4) }), { now: NOW }).bucket).toBe("fail");
  });
});

describe("AT-7 preferences, no-preference, inflation, conflicts", () => {
  const c = crit([
    rule("beds", "required", { kind: "range", min: 3 }),
    rule("officeMain", "preferred", { kind: "bool" }, { weight: 3 }),
    rule("basement", "preferred", { kind: "bool" }, { weight: 1 }),
  ]);
  it("preferred adjusts score without excluding", () => {
    const yes = evaluateMatch(c, evidence({ beds: mls(3), officeMain: mls(true), basement: mls(false) }), { now: NOW });
    const no = evaluateMatch(c, evidence({ beds: mls(3), officeMain: mls(false), basement: mls(false) }), { now: NOW });
    expect(yes.bucket).toBe("confirmed");
    expect(no.bucket).toBe("confirmed");
    expect(yes.preferenceScore).toBe(75);
    expect(no.preferenceScore).toBe(0);
  });
  it("missing attributes don't inflate the score", () => {
    const r = evaluateMatch(c, evidence({ beds: mls(3) }), { now: NOW });
    expect(r.preferenceScore).toBe(0);
  });
  it("no preference (no rule) is ignored", () => {
    expect(evaluateMatch(crit([]), evidence({}), { now: NOW }).bucket).toBe("confirmed");
  });
  it("contradictory sources route to verification instead of overwriting", () => {
    const e = resolveEvidence([ev(2, "reported", "mls"), ev(3, "reported", "mls"), ev(1, "estimated", "ai_estimate")]);
    expect(e.value).toBe(2);
    const conflicted = resolveEvidence([ev(2, "reported", "county"), ev(3, "reported", "floorplan")]);
    expect(conflicted.state).toBe("conflicting");
    const r = evaluateMatch(crit([rule("bedroomsMain", "required", { kind: "range", min: 2 })]), evidence({ bedroomsMain: conflicted as ReturnType<typeof ev> }), { now: NOW });
    expect(r.bucket).toBe("potential");
    expect(r.unresolved[0].outcome).toBe("conflict");
  });
  it("manual confirmation outranks MLS and inference, keeping the disagreement on record", () => {
    const e = resolveEvidence([ev("W", "estimated", "gis"), ev("E", "confirmed", "agent")]);
    expect(e.value).toBe("E");
    expect(e.state).toBe("confirmed");
    expect(e.conflicts?.[0]).toEqual({ value: "W", source: "gis" });
  });
  it("near misses are reported, never admitted", () => {
    const r = evaluateMatch(crit([rule("beds", "required", { kind: "range", min: 5 })]), evidence({ beds: mls(4) }), { now: NOW });
    expect(isNearMiss(r)).toBe(true);
    expect(r.bucket).toBe("fail");
  });
});

describe("validation and migration", () => {
  it("rejects contradictions before saving", () => {
    const issues = validateCriteria(crit([
      rule("beds", "required", { kind: "range", min: 5, max: 3 }),
      rule("privatePool", "required", { kind: "bool" }),
      rule("privatePool", "avoid", { kind: "bool" }),
    ]));
    expect(issues.filter((x) => x.level === "error").length).toBeGreaterThanOrEqual(2);
  });
  it("flags level counts exceeding the total", () => {
    const issues = validateCriteria(crit([
      rule("beds", "required", { kind: "range", max: 3 }),
      rule("bedroomsMain", "required", { kind: "range", min: 2 }),
      rule("bedroomsUpper", "required", { kind: "range", min: 2 }),
    ]));
    expect(issues.some((x) => /add up to 4/.test(x.message))).toBe(true);
  });
  it("legacy saved searches migrate without weakening hard rules", () => {
    const s = { ...emptySavedSearch("s1"), facingMode: "required" as const, hard: { maxBudget: 900_000, minBeds: 4, minBaths: null, minSqft: null, minLotAcres: 0.5, maxDriveMinutes: null, acceptableFacings: ["N", "E"] as ("N" | "E")[] } };
    const c = criteriaFromLegacy(s);
    expect(c.vastuEnabled).toBe(true);
    expect(c.rules.filter((r) => r.mode === "required").map((r) => r.field).sort()).toEqual(["beds", "facing", "lotAcres", "price"]);
    const pref = criteriaFromLegacy({ ...s, facingMode: "preferred" });
    expect(pref.rules.find((r) => r.field === "facing")?.mode).toBe("preferred");
  });
  it("sanitizes untrusted criteria (unknown fields, invalid enums, junk)", () => {
    const c = sanitizeCriteria({
      vastuEnabled: "yes",
      rules: [
        { field: "facing", mode: "required", test: { kind: "oneOf", values: ["E", "UP", 7] } },
        { field: "ssn", mode: "required", test: { kind: "bool" } },
        { field: "beds", mode: "delete", test: { kind: "range", min: 1 } },
        { field: "price", mode: "required", test: { kind: "range", max: "abc" } },
      ],
    });
    expect(c.vastuEnabled).toBe(false);
    expect(c.rules).toHaveLength(1);
    expect(c.rules[0].test).toEqual({ kind: "oneOf", values: ["E"] });
  });
});

describe("AT-10 demo evidence is labeled and unknowns stay unknown", () => {
  it("demo homes report as demo-sourced; live zero values are unknown", () => {
    const demo = propertyEvidence(DEMO_PROPERTIES[0]);
    expect(demo.price.source).toBe("demo");
    const live = propertyEvidence({ ...DEMO_PROPERTIES[0], details: undefined, source: "rentcast", sqft: 0, isDemo: false });
    expect(live.sqft.state).toBe("unknown");
    expect(live.privatePool.state).toBe("unknown");
    expect(live.driveMinutes.state).toBe("estimated");
  });
});
