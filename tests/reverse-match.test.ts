import { describe, it, expect } from "vitest";
import { reverseMatch, type ClientProfile } from "@/domain/reverse-match";
import { propertyEvidence, ev } from "@/domain/evidence";
import { emptyCriteria } from "@/domain/criteria";
import { DEMO_PROPERTIES } from "@/data/demo";

const NOW = Date.UTC(2026, 11, 18);
const home = DEMO_PROPERTIES.find((p) => p.id === "p-cardinal")!; // 5bd, main primary + 2 main beds, $985k

const prof = (id: string, name: string, rules: ClientProfile["criteria"]["rules"], shared: string[] = []): ClientProfile => ({
  profileId: id, clientId: `c-${id}`, clientName: name, criteria: { ...emptyCriteria(), rules }, sharedPropertyIds: new Set(shared),
});

describe("AT-8 reverse matching", () => {
  const profiles = [
    prof("a", "Ana", [{ id: "1", field: "beds", mode: "required", test: { kind: "range", min: 4 } }], ["p-cardinal"]),
    prof("b", "Ben", [{ id: "2", field: "bedroomsMain", mode: "required", test: { kind: "range", min: 2 } }, { id: "3", field: "stepFreeEntry", mode: "required", test: { kind: "bool" } }]),
    prof("c", "Cy", [{ id: "4", field: "price", mode: "required", test: { kind: "range", max: 700_000 } }]),
  ];
  it("counts clients independently per bucket and flags prior shares", () => {
    const r = reverseMatch(home.id, propertyEvidence(home), profiles, { now: NOW, listedAt: null });
    expect(r.confirmed.map((h) => h.clientName)).toEqual(["Ana"]);
    expect(r.confirmed[0].alreadyShared).toBe(true);
    expect(r.potential.map((h) => h.clientName)).toEqual(["Ben"]); // step-free entry unknown
  });
  it("re-evaluates after confirmed evidence — no stale counts", () => {
    const verified = { ...home, details: { ...home.details, stepFreeEntry: ev(true, "confirmed", "agent") } };
    const r = reverseMatch(home.id, propertyEvidence(verified), profiles, { now: NOW, listedAt: null });
    expect(r.confirmed.map((h) => h.clientName)).toEqual(["Ana", "Ben"]);
    expect(r.potential).toHaveLength(0);
  });
  it("re-evaluates after a criteria edit", () => {
    const edited = [...profiles.slice(0, 2), prof("c", "Cy", [{ id: "4", field: "price", mode: "required", test: { kind: "range", max: 1_000_000 } }])];
    const r = reverseMatch(home.id, propertyEvidence(home), edited, { now: NOW, listedAt: null });
    expect(r.confirmed.map((h) => h.clientName)).toEqual(["Ana", "Cy"]);
  });
});
