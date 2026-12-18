import { describe, it, expect } from "vitest";
import { detectHouseholdConflicts, proposeAgreed, evaluateHousehold, type HouseholdMember } from "@/domain/household";
import { suggestFromFeedback } from "@/domain/feedback";
import { intakeToCriteria, emptyIntake } from "@/domain/intake";
import { emptyCriteria, validateCriteria, type SearchCriteria } from "@/domain/criteria";
import { propertyEvidence } from "@/domain/evidence";
import { DEMO_PROPERTIES } from "@/data/demo";

const crit = (rules: SearchCriteria["rules"], o: Partial<SearchCriteria> = {}): SearchCriteria => ({ ...emptyCriteria(), rules, ...o });
const m = (id: string, rules: SearchCriteria["rules"]): HouseholdMember => ({ id, name: id, criteria: crit(rules), shareWithAgent: true });
const get = (id: string) => DEMO_PROPERTIES.find((p) => p.id === id)!;

describe("household profiles", () => {
  const a = m("Asha", [
    { id: "1", field: "privatePool", mode: "required", test: { kind: "bool" } },
    { id: "2", field: "price", mode: "required", test: { kind: "range", max: 1_200_000 } },
    { id: "3", field: "officeMain", mode: "preferred", test: { kind: "bool" } },
  ]);
  const b = m("Ben", [
    { id: "4", field: "privatePool", mode: "avoid", test: { kind: "bool" } },
    { id: "5", field: "price", mode: "required", test: { kind: "range", max: 1_000_000 } },
    { id: "6", field: "beds", mode: "required", test: { kind: "range", min: 4 } },
  ]);
  it("flags conflicting hard rules (pool required vs prohibited)", () => {
    const c = detectHouseholdConflicts([a, b]);
    expect(c).toHaveLength(1);
    expect(c[0].message).toMatch(/Asha requires .*Private pool.* Ben excludes/);
  });
  it("proposes the strictest non-conflicting agreement and leaves conflicts for resolution", () => {
    const p = proposeAgreed([a, b]);
    expect(p.unresolved).toHaveLength(1);
    expect(p.criteria.rules.some((r) => r.field === "privatePool")).toBe(false);
    expect(p.criteria.rules.find((r) => r.field === "price")?.test).toEqual({ kind: "range", min: null, max: 1_000_000 });
    expect(p.criteria.rules.some((r) => r.field === "beds")).toBe(true);
  });
  it("no joint confirmed match before agreement; average can't hide an agreed exclusion", () => {
    const ev = propertyEvidence(get("p-redmaple")); // private pool
    expect(evaluateHousehold({ members: [a, b], agreed: null, agreedAt: null }, ev, { now: 0 }).bucket).toBe("needs_agreement");
    const agreed = crit([{ id: "x", field: "privatePool", mode: "avoid", test: { kind: "bool" } }]);
    const r = evaluateHousehold({ members: [a, b], agreed, agreedAt: 1 }, ev, { now: 0 });
    expect(r.bucket).toBe("fail");
    expect(r.perMember.find((x) => x.name === "Asha")?.preferenceScore).toBe(100);
  });
  it("ranges that don't overlap conflict", () => {
    const c = detectHouseholdConflicts([
      m("A", [{ id: "1", field: "price", mode: "required", test: { kind: "range", max: 700_000 } }]),
      m("B", [{ id: "2", field: "price", mode: "required", test: { kind: "range", min: 900_000 } }]),
    ]);
    expect(c[0].message).toMatch(/don't overlap/);
  });
});

describe("feedback → suggestions", () => {
  const ev = (id: string) => { const p = DEMO_PROPERTIES.find((x) => x.id === id); return p ? propertyEvidence(p) : null; };
  it("suggests a soft pool avoidance after repeated pool-related passes; never a hard rule", () => {
    const s = suggestFromFeedback(
      [
        { propertyId: "p-redmaple", reaction: "pass", reasons: ["pool"] },
        { propertyId: "p-thistle", reaction: "pass", reasons: ["pool"] },
        { propertyId: "p-cardinal", reaction: "love", reasons: [] },
      ],
      ev,
      emptyCriteria(),
    );
    expect(s).toHaveLength(1);
    expect(s[0].rule).toMatchObject({ field: "privatePool", mode: "avoid", avoidHard: false });
    expect(s[0].basedOn).toBe(2);
  });
  it("needs at least two signals and skips fields already in the profile", () => {
    expect(suggestFromFeedback([{ propertyId: "p-redmaple", reaction: "pass", reasons: ["pool"] }], ev, emptyCriteria())).toHaveLength(0);
    const already = crit([{ id: "p", field: "privatePool", mode: "required", test: { kind: "bool" } }]);
    expect(suggestFromFeedback([
      { propertyId: "p-redmaple", reaction: "pass", reasons: ["pool"] },
      { propertyId: "p-thistle", reaction: "pass", reasons: ["pool"] },
    ], ev, already)).toHaveLength(0);
  });
});

describe("guided intake", () => {
  it("turns property needs into a valid draft with a recap; guest-on-main counts the primary", () => {
    const { criteria, recap } = intakeToCriteria({
      ...emptyIntake(),
      areas: ["Cary", "Apex"],
      budgetMax: 850_000,
      bedsMin: 4,
      primaryOnMain: "required",
      guestOnMain: "required",
      pool: "avoid",
      timeframe: "3_months",
    });
    expect(criteria.rules.find((r) => r.field === "bedroomsMain")?.test).toEqual({ kind: "range", min: 2 });
    expect(validateCriteria(criteria).filter((i) => i.level === "error")).toEqual([]);
    expect(recap.at(-1)).toMatch(/not a filter/);
    expect(criteria.vastuEnabled).toBe(false);
  });
  it("Vastu is opt-in and preferred unless marked strict", () => {
    const c = intakeToCriteria({ ...emptyIntake(), vastu: { enabled: true, facings: ["E", "N"], strict: false } }).criteria;
    expect(c.rules[0]).toMatchObject({ field: "facing", mode: "preferred" });
  });
});

import { radarEmail } from "@/domain/alerts";
describe("change-alert email", () => {
  it("labels status honestly and escapes names", () => {
    const e = radarEmail({
      searchName: "<i>Cary</i>",
      searchId: "s1",
      appUrl: "https://app.test",
      items: [{ address: "1 Main", o: { id: "x", type: "price_into_budget", listingKey: "k", propertyId: "p1", profileId: "s1", clientName: "you", at: 0, atSource: "observed", why: "Price dropped.", nextAction: "", bucket: "potential" } }],
    });
    expect(e.subject).toBe("1 update for “<i>Cary</i>”");
    expect(e.text).toMatch(/Needs verification before touring/);
    expect(e.html).not.toContain("<i>Cary</i>");
  });
});
