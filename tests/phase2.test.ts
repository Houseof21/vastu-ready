import { describe, it, expect } from "vitest";
import { verifiedEvidence, buildVerificationQueue, auditTrail, validateVerificationValue, listingAgentQuestions, type VerificationEntry } from "@/domain/verification";
import { preTourChecklist, preTourText } from "@/domain/pretour";
import { buildOpportunities } from "@/domain/opportunity";
import { simulateFlexibility } from "@/domain/what-if";
import { emptyCriteria, type SearchCriteria } from "@/domain/criteria";
import { propertyEvidence } from "@/domain/evidence";
import { evaluateMatch } from "@/domain/match";
import { buildDemoActivity } from "@/data/demo-activity";
import { DEMO_PROPERTIES } from "@/data/demo";

const NOW = Date.UTC(2026, 11, 18, 17);
const get = (id: string) => DEMO_PROPERTIES.find((p) => p.id === id)!;
const crit = (rules: SearchCriteria["rules"], o: Partial<SearchCriteria> = {}): SearchCriteria => ({ ...emptyCriteria(), rules, ...o });
const entry = (o: Partial<VerificationEntry>): VerificationEntry => ({ id: `v${Math.random()}`, propertyId: "p-ember", field: "stepFreeEntry", value: true, method: "site_visit", by: "Agent A", at: NOW, ...o });

const stepFree = crit([
  { id: "b", field: "beds", mode: "required", test: { kind: "range", min: 4 } },
  { id: "s", field: "stepFreeEntry", mode: "required", test: { kind: "bool" } },
]);

describe("verification", () => {
  it("agent confirmation qualifies a potential match and is audited", () => {
    const p = get("p-ember");
    expect(evaluateMatch(stepFree, propertyEvidence(p), { now: NOW }).bucket).toBe("potential");
    const log = [entry({})];
    const ev = verifiedEvidence(p, log);
    expect(ev.stepFreeEntry).toMatchObject({ value: true, state: "confirmed", source: "agent" });
    expect(evaluateMatch(stepFree, ev, { now: NOW }).bucket).toBe("confirmed");
    expect(auditTrail(log, "p-ember")).toHaveLength(1);
  });
  it("a listing-agent answer that disagrees with the MLS becomes a conflict, not an overwrite", () => {
    const p = { ...get("p-cardinal"), source: "mls" as const, isDemo: false, details: { bedroomsMain: { value: 2, state: "reported" as const, source: "mls" as const, observedAt: 1 } } };
    const ev = verifiedEvidence(p, [entry({ propertyId: p.id, field: "bedroomsMain", value: 3, method: "listing_agent" })]);
    expect(ev.bedroomsMain.state).toBe("conflicting");
  });
  it("a later in-person confirmation resolves the conflict and keeps the history", () => {
    const p = { ...get("p-cardinal"), source: "mls" as const, isDemo: false, details: { bedroomsMain: { value: 2, state: "reported" as const, source: "mls" as const, observedAt: 1 } } };
    const log = [
      entry({ propertyId: p.id, field: "bedroomsMain", value: 3, method: "listing_agent", at: NOW - 10 }),
      entry({ propertyId: p.id, field: "bedroomsMain", value: 3, method: "site_visit", at: NOW }),
    ];
    const ev = verifiedEvidence(p, log);
    expect(ev.bedroomsMain).toMatchObject({ value: 3, state: "confirmed" });
    expect(ev.bedroomsMain.conflicts).toEqual([{ value: 2, source: "mls" }]);
    expect(auditTrail(log, p.id, "bedroomsMain")).toHaveLength(2);
  });
  it("validates values by field type", () => {
    expect(validateVerificationValue("bedroomsMain", "2")).toEqual({ ok: true, value: 2 });
    expect(validateVerificationValue("bedroomsMain", "2.5").ok).toBe(false);
    expect(validateVerificationValue("facing", "UP").ok).toBe(false);
    expect(validateVerificationValue("stepFreeEntry", "yes")).toEqual({ ok: true, value: true });
  });
  it("queue prioritizes attributes blocking the most clients", () => {
    const profiles = [
      { profileId: "1", clientName: "Ana", criteria: stepFree },
      { profileId: "2", clientName: "Ben", criteria: stepFree },
      { profileId: "3", clientName: "Cy", criteria: crit([{ id: "o", field: "officeMain", mode: "required", test: { kind: "bool" } }]) },
    ];
    const q = buildVerificationQueue(DEMO_PROPERTIES, profiles, [], { now: NOW });
    expect(q[0].field).toBe("stepFreeEntry");
    expect(q[0].clients).toEqual(["Ana", "Ben"]);
    const after = buildVerificationQueue(DEMO_PROPERTIES, profiles, [entry({})], { now: NOW });
    expect(after.some((t) => t.propertyId === "p-ember" && t.field === "stepFreeEntry")).toBe(false);
  });
  it("questions are objective and deduplicated", () => {
    const q = listingAgentQuestions(["primaryLevel", "bedroomsMain", "primaryLevel"]);
    expect(q).toHaveLength(2);
    expect(q[0].question).toMatch(/entry \(main\) level/);
  });
});

describe("pre-tour checklist (master example)", () => {
  it("5 beds, 2 on main incl. primary, east facing, step-free unknown → potential with one question", () => {
    const c = crit([
      { id: "1", field: "beds", mode: "required", test: { kind: "range", min: 5 } },
      { id: "2", field: "bedroomsMain", mode: "required", test: { kind: "range", min: 2 } },
      { id: "3", field: "primaryLevel", mode: "required", test: { kind: "oneOf", values: ["main"] } },
      { id: "4", field: "stepFreeEntry", mode: "required", test: { kind: "bool" } },
    ]);
    const t = preTourChecklist(c, propertyEvidence(get("p-cardinal")), { now: NOW });
    expect(t.match.bucket).toBe("potential");
    expect(t.mustHaves.filter((m) => m.status === "pass")).toHaveLength(3);
    expect(t.questions.map((q) => q.field)).toEqual(["stepFreeEntry"]);
    const text = preTourText(get("p-cardinal"), "Ana", t);
    expect(text).toMatch(/FICTIONAL DEMO HOME/);
    expect(text).toMatch(/don't replace an inspection/);
  });
});

describe("Opportunity Radar", () => {
  const store = buildDemoActivity(NOW);
  const records = Object.values(store.records);
  const events = Object.values(store.events);
  const evidenceFor = (id: string) => { const p = DEMO_PROPERTIES.find((x) => x.id === id); return p ? propertyEvidence(p) : null; };
  const budget = crit([{ id: "p", field: "price", mode: "required", test: { kind: "range", max: 920_000 } }]);
  it("surfaces a price drop into budget exactly once per identity", () => {
    const a = buildOpportunities({ records, events, evidenceFor, profiles: [{ profileId: "x", clientName: "Ana", criteria: budget }], now: NOW, snapshot: {} });
    const drops = a.opportunities.filter((o) => o.type === "price_into_budget");
    expect(drops).toHaveLength(1);
    expect(drops[0].propertyId).toBe("p-birchwood"); // $925k → $910k crosses $920k
    const b = buildOpportunities({ records, events, evidenceFor, profiles: [{ profileId: "x", clientName: "Ana", criteria: budget }], now: NOW, snapshot: a.snapshot });
    expect(b.opportunities.map((o) => o.id)).toEqual(a.opportunities.map((o) => o.id));
  });
  it("potential → confirmed after verification creates an upgrade event", () => {
    const profiles = [{ profileId: "y", clientName: "Ben", criteria: stepFree }];
    const first = buildOpportunities({ records, events, evidenceFor, profiles, now: NOW, snapshot: {} });
    expect(first.snapshot["y|p-ember"]).toBe("potential");
    const verified = (id: string) => { const p = DEMO_PROPERTIES.find((x) => x.id === id); return p ? verifiedEvidence(p, [entry({})]) : null; };
    const second = buildOpportunities({ records, events, evidenceFor: verified, profiles, now: NOW, snapshot: first.snapshot });
    expect(second.opportunities.some((o) => o.type === "upgraded_to_confirmed" && o.propertyId === "p-ember")).toBe(true);
  });
});

describe("what-if simulator", () => {
  it("reports exact deltas on the same snapshot and never mutates the profile", () => {
    const c = crit([
      { id: "p", field: "price", mode: "required", test: { kind: "range", max: 900_000 } },
      { id: "b", field: "beds", mode: "required", test: { kind: "range", min: 5 } },
    ]);
    const frozen = JSON.stringify(c);
    const items = DEMO_PROPERTIES.map((p) => ({ ev: propertyEvidence(p), listedAt: null }));
    const w = simulateFlexibility(c, items, NOW);
    expect(JSON.stringify(c)).toBe(frozen);
    for (const s of w.scenarios) {
      let confirmed = 0;
      for (const it of items) if (evaluateMatch(s.criteria, it.ev, { now: NOW }).bucket === "confirmed") confirmed++;
      expect(s.confirmed).toBe(confirmed);
      expect(s.gainTotal).toBeGreaterThan(0);
    }
    expect(w.scenarios[0].change).toMatch(/→/);
  });
});

import { formatUsd } from "@/lib/format";
describe("deterministic compact currency (hydration-safe)", () => {
  it("formats the same everywhere", () => {
    expect(formatUsd(1_200_000, { compact: true })).toBe("$1.2M");
    expect(formatUsd(1_234_567, { compact: true })).toBe("$1.23M");
    expect(formatUsd(925_000, { compact: true })).toBe("$925K");
    expect(formatUsd(-15_000, { compact: true })).toBe("-$15K");
    expect(formatUsd(950)).toBe("$950");
  });
});
