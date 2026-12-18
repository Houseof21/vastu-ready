import { describe, it, expect } from "vitest";
import { decideFacing, prioritizeFacingJobs, sectorsWithin, type GisFacingInput } from "@/domain/facing-pipeline";
import { evaluateMatch } from "@/domain/match";
import { emptyCriteria } from "@/domain/criteria";
import { propertyEvidence } from "@/domain/evidence";
import { DEMO_PROPERTIES } from "@/data/demo";

const base: GisFacingInput = {
  bearingDeg: 92, cardinal: "E", uncertaintyDeg: 14, roadPosition: "mid_block",
  needsConfirmation: ["no_entrance"], elongation: 1.6, coverage: "wake", observedAt: 1,
};

describe("automated facing estimate", () => {
  it("clear geometry → estimated (never confirmed), with uncertainty noted", () => {
    const d = decideFacing(base);
    expect(d.evidence).toMatchObject({ value: "E", state: "estimated", source: "gis" });
    expect(d.evidence.note).toMatch(/±14°/);
    expect(d.ambiguous).toBe(false);
  });
  it("corner lot → unknown with both street sides as candidates", () => {
    const d = decideFacing({ ...base, roadPosition: "corner" });
    expect(d.evidence.value).toBeNull();
    expect(d.evidence.state).toBe("unknown");
    expect(d.candidates).toEqual(expect.arrayContaining(["E", "N", "S"]));
    expect(d.reasons[0]).toMatch(/Corner lot/);
  });
  it("near a sector boundary, square or rotated footprints stay unknown", () => {
    expect(decideFacing({ ...base, bearingDeg: 67, needsConfirmation: ["near_sector_boundary"] }).evidence.state).toBe("unknown");
    expect(decideFacing({ ...base, elongation: 1.02 }).evidence.state).toBe("unknown");
    expect(decideFacing({ ...base, needsConfirmation: ["footprint_unaligned"] }).evidence.state).toBe("unknown");
    expect(decideFacing({ ...base, uncertaintyDeg: 45 }).evidence.state).toBe("unknown");
  });
  it("no footprint → unknown with no candidates", () => {
    expect(decideFacing({ ...base, bearingDeg: null, cardinal: null }).candidates).toEqual([]);
  });
  it("an estimate can never satisfy a Required facing rule on its own", () => {
    const p = { ...DEMO_PROPERTIES[0], source: "mls" as const, isDemo: false, details: { facing: decideFacing(base).evidence }, vastu: { ...DEMO_PROPERTIES[0].vastu, facingDirection: { value: null, confidence: 0, source: "unknown" as const } } };
    const c = { ...emptyCriteria(), vastuEnabled: true, rules: [{ id: "f", field: "facing" as const, mode: "required" as const, test: { kind: "oneOf" as const, values: ["E"] } }] };
    expect(evaluateMatch(c, propertyEvidence(p), { now: 0 }).bucket).toBe("potential");
  });
  it("sector spread is symmetric and bounded", () => {
    expect(sectorsWithin(0, 10)).toEqual(["N"]);
    expect(sectorsWithin(22, 10)).toEqual(["N", "NE"]);
  });
});

describe("facing job priority", () => {
  const NOW = 100 * 86_400_000;
  const job = (k: string, o = {}) => ({ listingKey: k, address: `${k} St`, facingState: "unknown" as const, demand: 0, listedAt: 0, lastAttemptAt: null, ...o });
  it("skips confirmed/reported and recent attempts; demand first, then newest", () => {
    const out = prioritizeFacingJobs([
      job("a", { demand: 1 }),
      job("b", { demand: 5 }),
      job("c", { facingState: "confirmed", demand: 9 }),
      job("d", { demand: 5, listedAt: 10 }),
      job("e", { demand: 9, lastAttemptAt: NOW - 86_400_000 }),
      job("f", { demand: 9, lastAttemptAt: NOW - 8 * 86_400_000 }),
    ], NOW, 10);
    expect(out.map((j) => j.listingKey)).toEqual(["f", "d", "b", "a"]);
  });
});
