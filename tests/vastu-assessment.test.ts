import { describe, expect, it } from "vitest";
import { BALANCED_PACK, assessVastu, type RuleInput } from "@/domain/vastu/assessment";
import { analyzeVastu } from "@/domain/vastu/engine";
import { DEMO_PROPERTIES } from "@/data/demo";
import type { PropertyVastu } from "@/domain/types";

const rule = (p: Partial<RuleInput>): RuleInput => ({
  key: "k", label: "K", weight: 0.1, critical: false, known: 1, credit: 80, evidence: "confirmed", howToVerify: "check k", ...p,
});

describe("assessVastu", () => {
  it("alignment counts only known rules; coverage reports the rest", () => {
    const a = assessVastu([
      rule({ key: "facing", label: "Facing", weight: 0.5, critical: true, credit: 90 }),
      rule({ key: "kitchen", weight: 0.3, credit: 60 }),
      rule({ key: "bath", weight: 0.2, known: 0, credit: 70, evidence: "unknown" }),
    ]);
    expect(a.alignment).toBe(Math.round((100 * (0.5 * 0.9 + 0.3 * 0.6)) / 0.8)); // 79, unknown adds nothing
    expect(a.coverage).toBeCloseTo(0.8, 6);
    expect(a.rules.find((r) => r.key === "bath")!.outcome).toBe("unknown");
  });
  it("unknown inputs never add favorable credit (the old engine gave them 70)", () => {
    const allUnknownButFacing = assessVastu([
      rule({ key: "facing", label: "Facing", weight: 0.22, critical: true, credit: 46 }),
      ...Array.from({ length: 8 }, (_, i) => rule({ key: `x${i}`, weight: 0.0975, known: 0, credit: 70, evidence: "unknown" })),
    ]);
    expect(allUnknownButFacing.state).toBe("insufficient_evidence"); // 22% coverage < 50%
    expect(allUnknownButFacing.alignment).toBeNull();
  });
  it("a critical unknown (facing) means insufficient evidence even with high coverage elsewhere", () => {
    const a = assessVastu([
      rule({ key: "facing", label: "Facing", weight: 0.2, critical: true, known: 0, evidence: "unknown" }),
      rule({ key: "a", weight: 0.4 }),
      rule({ key: "b", weight: 0.4 }),
    ]);
    expect(a.state).toBe("insufficient_evidence");
    expect(a.missingCritical).toEqual(["Facing"]);
    expect(a.label).toBe("Not enough data for a Vastu score");
  });
  it("an unreviewed (draft) pack is always provisional", () => {
    const a = assessVastu([rule({ critical: true, weight: 1 })]);
    expect(BALANCED_PACK.status).toBe("draft");
    expect(BALANCED_PACK.reviewedBy).toBeNull();
    expect(a.state).toBe("provisional");
    expect(a.label).toContain("Provisional");
    const validated = assessVastu([rule({ critical: true, weight: 1 })], { ...BALANCED_PACK, status: "validated", reviewedBy: "Test Practitioner" });
    expect(validated.state).toBe("assessed");
  });
  it("confidence reflects how much rests on confirmed evidence, separately from alignment", () => {
    const est = assessVastu([rule({ critical: true, weight: 0.6, evidence: "estimated" }), rule({ weight: 0.4, evidence: "estimated" })]);
    const conf = assessVastu([rule({ critical: true, weight: 0.6 }), rule({ weight: 0.4 })]);
    expect(est.alignment).toBe(conf.alignment);
    expect(est.confidence).toBe("medium");
    expect(conf.confidence).toBe("high");
    expect(est.evidenceMix.estimated).toBe(1);
  });
  it("next steps put the critical gap first", () => {
    const a = assessVastu([
      rule({ key: "kitchen", weight: 0.3, known: 0, evidence: "unknown", howToVerify: "find kitchen" }),
      rule({ key: "facing", critical: true, weight: 0.2, known: 0, evidence: "unknown", howToVerify: "confirm facing" }),
    ]);
    expect(a.nextSteps[0]).toBe("confirm facing");
  });
  it("no rules evaluated → none, never a number", () => {
    const a = assessVastu([rule({ known: 0, evidence: "unknown", critical: true })]);
    expect(a.alignment).toBeNull();
    expect(a.confidence).toBe("none");
  });
});

describe("engine integration", () => {
  const unknown = <T,>() => ({ value: null as T | null, confidence: 0, source: "unknown" as const });
  const blank: PropertyVastu = {
    facingDirection: unknown(), entranceDirection: unknown(), lotShape: unknown(), roadPosition: unknown(), openSpaceNE: unknown(),
    kitchenZone: unknown(), primaryBedroomZone: unknown(), bathroomZones: unknown(), staircaseZone: unknown(), brahmasthan: unknown(),
    garageZone: unknown(), waterFeatures: unknown(),
  };
  it("a home with nothing known shows no Vastu score (the old engine reported ~70)", () => {
    const a = analyzeVastu(blank, "balanced");
    expect(a.assessment!.state).toBe("insufficient_evidence");
    expect(a.assessment!.coverage).toBe(0);
    expect(a.categories.every((c) => c.known === false)).toBe(true);
  });
  it("facing known alone is still not enough", () => {
    const a = analyzeVastu({ ...blank, facingDirection: { value: "E", confidence: 0.62, source: "satellite" } }, "balanced");
    expect(a.assessment!.state).toBe("insufficient_evidence");
  });
  it("complete fictional demo homes get a provisional score labelled as reported (demo) evidence", () => {
    const p = DEMO_PROPERTIES.find((x) => x.vastu)!;
    const a = analyzeVastu(p.vastu, "balanced");
    expect(a.assessment!.state).toBe("provisional");
    expect(a.vastuScore).toBe(a.assessment!.alignment);
    expect(a.assessment!.evidenceMix.reported).toBeGreaterThan(0);
  });
});

describe("unknown is a gap, not a concern", () => {
  it("an unknown center (Brahmasthan) isn't listed as a correctable concern", () => {
    const unknown = <T,>() => ({ value: null as T | null, confidence: 0, source: "unknown" as const });
    const v = {
      facingDirection: { value: "E" as const, confidence: 0.9, source: "manual" as const }, entranceDirection: unknown(),
      lotShape: unknown(), roadPosition: unknown(), openSpaceNE: unknown(), kitchenZone: unknown(), primaryBedroomZone: unknown(),
      bathroomZones: unknown(), staircaseZone: unknown(), brahmasthan: unknown(), garageZone: unknown(), waterFeatures: unknown(),
    } as unknown as PropertyVastu;
    const a = analyzeVastu(v, "strict");
    const center = a.categories.find((c) => c.key === "brahmasthan")!;
    expect(center.known).toBe(false);
    expect(center.correctability).toBeNull();
  });
});
