import { describe, it, expect } from "vitest";
import { emptyIntake, intakeToCriteria, type IntakeAnswers } from "@/domain/intake";
import { evaluateMatch } from "@/domain/match";
import { ev, unknownEvidence, type EvidenceMap, type FieldKey } from "@/domain/evidence";

/** The brief's Sample Buyer, entered through the interview instead of by hand. */
const SAMPLE: IntakeAnswers = {
  ...emptyIntake(),
  areas: ["Cary", "Apex"],
  budgetMin: 650_000,
  budgetMax: 850_000,
  bedsMin: 5,
  primaryOnMain: "required",
  guestOnMain: "required",
  garageMin: 3,
  garageNeed: "preferred",
  pool: "never",
  construction: "new_preferred",
  facing: { values: ["N", "E", "NE"], need: "required" },
  vastu: { enabled: false, facings: [], strict: false },
  paths: { ready: true, renovation: true, custom: false, renovationScope: "cosmetic" },
};

const KEYS: FieldKey[] = ["price","city","zip","area","beds","baths","fullBaths","sqft","lotAcres","yearBuilt","stories","primaryLevel","bedroomsMain","bedroomsUpper","bedroomsLower","fullBathMain","officeMain","garageSpaces","privatePool","communityPool","hoaMonthly","stepFreeEntry","newConstruction","basement","driveMinutes","homeType","facing","entrance"];
const c = <T,>(v: T) => ev(v, "confirmed", "agent");
const home = (over: Partial<Record<FieldKey, ReturnType<typeof ev>>> = {}): EvidenceMap =>
  Object.assign(Object.fromEntries(KEYS.map((k) => [k, unknownEvidence()])) as unknown as EvidenceMap, {
    city: c("Cary"), price: c(720_000), beds: c(5), primaryLevel: c("main"), bedroomsMain: c(2),
    facing: c("E"), privatePool: c(false), newConstruction: c(false), garageSpaces: c(2),
  }, over);

describe("intake v2 → canonical criteria", () => {
  const { criteria, recap } = intakeToCriteria(SAMPLE);
  const rule = (f: string) => criteria.rules.find((r) => r.field === f);

  it("captures the budget as a range and main-level bedrooms as 2 (primary + guest)", () => {
    expect(rule("price")?.test).toEqual({ kind: "range", min: 650_000, max: 850_000 });
    expect(rule("bedroomsMain")?.test).toEqual({ kind: "range", min: 2 });
  });
  it("asks facing independently of Vastu and keeps it required", () => {
    expect(criteria.vastuEnabled).toBe(false);
    expect(rule("facing")).toMatchObject({ mode: "required", test: { kind: "oneOf", values: ["N", "E", "NE"] } });
  });
  it("new construction preferred, garage preferred, private pool excluded", () => {
    expect(rule("newConstruction")?.mode).toBe("preferred");
    expect(rule("garageSpaces")?.mode).toBe("preferred");
    expect(rule("privatePool")).toMatchObject({ mode: "avoid" });
    expect(rule("privatePool")?.avoidHard).not.toBe(false);
  });
  it("matches exactly like the hand-built acceptance profile", () => {
    expect(evaluateMatch(criteria, home(), { now: 0 }).bucket).toBe("confirmed");
    expect(evaluateMatch(criteria, home({ bedroomsMain: c(1) }), { now: 0 }).bucket).toBe("fail");
    expect(evaluateMatch(criteria, home({ bedroomsMain: unknownEvidence() }), { now: 0 }).bucket).toBe("potential");
    expect(evaluateMatch(criteria, home({ facing: unknownEvidence() }), { now: 0 }).bucket).toBe("potential");
    expect(evaluateMatch(criteria, home({ privatePool: c(true) }), { now: 0 }).bucket).toBe("fail");
  });
  it("the recap says plainly what is required vs preferred, and records the paths without filtering", () => {
    expect(recap.some((l) => l.startsWith("Must not have") && /pool/i.test(l))).toBe(true);
    expect(recap.some((l) => l.startsWith("Nice to have") && /garage/i.test(l))).toBe(true);
    expect(recap.some((l) => l.startsWith("Open to") && l.includes("Renovation Potential"))).toBe(true);
    expect(criteria.rules.some((r) => (r.field as string) === "paths")).toBe(false);
  });
  it("'Rather not' is a soft dislike, not an exclusion", () => {
    const soft = intakeToCriteria({ ...SAMPLE, pool: "avoid" }).criteria;
    expect(soft.rules.find((r) => r.field === "privatePool")?.avoidHard).toBe(false);
    expect(evaluateMatch(soft, home({ privatePool: c(true) }), { now: 0 }).bucket).toBe("confirmed");
  });
  it("older answers with only a Vastu facing still work", () => {
    const legacy = intakeToCriteria({ ...emptyIntake(), facing: undefined, vastu: { enabled: true, facings: ["E"], strict: true } }).criteria;
    expect(legacy.rules.find((r) => r.field === "facing")?.mode).toBe("required");
  });
});

describe("intake: one-story (ranch) branch", () => {
  it("requires one story and skips main-level bedroom rules (every bedroom is on the main level)", () => {
    const { criteria, recap } = intakeToCriteria({ ...SAMPLE, stories: "one" });
    expect(criteria.rules.find((r) => r.field === "stories")).toMatchObject({ mode: "required", test: { kind: "range", max: 1 } });
    expect(criteria.rules.some((r) => r.field === "primaryLevel" || r.field === "bedroomsMain")).toBe(false);
    expect(criteria.rules.find((r) => r.field === "beds")?.test).toEqual({ kind: "range", min: 5 });
    expect(recap.some((l) => /Stories/i.test(l))).toBe(true);
  });
  it("two or more floors is its own requirement; 'either' adds nothing", () => {
    expect(intakeToCriteria({ ...SAMPLE, stories: "two_plus" }).criteria.rules.find((r) => r.field === "stories")?.test).toEqual({ kind: "range", min: 2 });
    expect(intakeToCriteria({ ...SAMPLE, stories: "either" }).criteria.rules.some((r) => r.field === "stories")).toBe(false);
  });
  it("a reversed budget is caught as an error before saving", async () => {
    const { validateCriteria } = await import("@/domain/criteria");
    const { criteria } = intakeToCriteria({ ...SAMPLE, budgetMin: 900_000, budgetMax: 800_000 });
    expect(validateCriteria(criteria).some((i) => i.level === "error" && /minimum is above maximum/.test(i.message))).toBe(true);
  });
});
