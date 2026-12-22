import { describe, it, expect } from "vitest";
import { evaluateMatch } from "@/domain/match";
import { ev, unknownEvidence, type EvidenceMap, type FieldKey } from "@/domain/evidence";
import { emptyCriteria, validateCriteria, type CriterionRule, type SearchCriteria } from "@/domain/criteria";

/**
 * Consolidated upgrade brief, "Example structured acceptance scenario":
 * Cary or Apex; $650k–$850k; new construction preferred (resale allowed); 5+ bedrooms;
 * primary + one more bedroom on main (main-level minimum 2); 3-car garage preferred;
 * N/E/NE facing required; private pool prohibited. Vastu itself is OFF.
 */
const NOW = Date.UTC(2026, 11, 22, 15);
const R = (id: string, field: FieldKey, mode: CriterionRule["mode"], test: CriterionRule["test"]): CriterionRule => ({ id, field, mode, test });
const SAMPLE: SearchCriteria = {
  ...emptyCriteria(),
  vastuEnabled: false,
  rules: [
    R("city", "city", "required", { kind: "oneOf", values: ["Cary", "Apex"] }),
    R("price", "price", "required", { kind: "range", min: 650_000, max: 850_000 }),
    R("new", "newConstruction", "preferred", { kind: "bool" }),
    R("beds", "beds", "required", { kind: "range", min: 5 }),
    R("primary", "primaryLevel", "required", { kind: "oneOf", values: ["main"] }),
    R("bedsMain", "bedroomsMain", "required", { kind: "range", min: 2 }),
    R("garage", "garageSpaces", "preferred", { kind: "range", min: 3 }),
    R("facing", "facing", "required", { kind: "oneOf", values: ["N", "E", "NE"] }),
    R("pool", "privatePool", "avoid", { kind: "bool" }),
  ],
};

const KEYS: FieldKey[] = ["price","city","zip","area","beds","baths","fullBaths","sqft","lotAcres","yearBuilt","stories","primaryLevel","bedroomsMain","bedroomsUpper","bedroomsLower","fullBathMain","officeMain","garageSpaces","privatePool","communityPool","hoaMonthly","stepFreeEntry","newConstruction","basement","driveMinutes","homeType","facing","entrance"];
const c = <T,>(v: T) => ev(v, "confirmed", "agent");
function home(over: Partial<Record<FieldKey, ReturnType<typeof ev>>>): EvidenceMap {
  const m = Object.fromEntries(KEYS.map((k) => [k, unknownEvidence()])) as unknown as EvidenceMap;
  return Object.assign(m, {
    city: c("Apex"), price: c(799_000), beds: c(5), primaryLevel: c("main"), bedroomsMain: c(2),
    facing: c("NE"), privatePool: c(false), newConstruction: c(false), garageSpaces: c(2),
  }, over);
}
const run = (over: Partial<Record<FieldKey, ReturnType<typeof ev>>> = {}) => evaluateMatch(SAMPLE, home(over), { now: NOW });

describe("acceptance: Sample Buyer profile", () => {
  it("is a valid profile (primary + guest on main = 2 on main, not 3)", () => {
    expect(validateCriteria(SAMPLE).filter((i) => i.level === "error")).toEqual([]);
  });
  it("a resale home meeting every hard rule is confirmed (new construction was only preferred)", () => {
    const r = run();
    expect(r.bucket).toBe("confirmed");
    expect(r.preferenceScore).toBeLessThan(100); // misses the preferred new build + 3-car garage
  });
  it("only one confirmed main-level bedroom fails the hard requirement", () => {
    expect(run({ bedroomsMain: c(1) }).bucket).toBe("fail");
  });
  it("unknown main-level bedroom count is potential / needs verification, not confirmed", () => {
    const r = run({ bedroomsMain: unknownEvidence() });
    expect(r.bucket).toBe("potential");
    expect(r.unresolved.map((x) => x.field)).toContain("bedroomsMain");
  });
  it("unknown or merely estimated facing is potential, never confirmed", () => {
    expect(run({ facing: unknownEvidence() }).bucket).toBe("potential");
    expect(run({ facing: ev("NE", "estimated", "gis") }).bucket).toBe("potential");
  });
  it("facing is enforced even though Vastu is off", () => {
    expect(run({ facing: c("W") }).bucket).toBe("fail");
  });
  it("a confirmed private pool is excluded; a community pool is not the same thing", () => {
    expect(run({ privatePool: c(true) }).bucket).toBe("fail");
    expect(run({ communityPool: c(true) }).bucket).toBe("confirmed");
  });
  it("outside Cary/Apex or over budget fails", () => {
    expect(run({ city: c("Durham") }).bucket).toBe("fail");
    expect(run({ price: c(900_000) }).bucket).toBe("fail");
  });
});
