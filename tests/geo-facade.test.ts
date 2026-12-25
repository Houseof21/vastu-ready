import { describe, expect, it } from "vitest";
import { facades, frontageCandidates, signedArea, simplifyRing, type Ring } from "@/domain/geo/facade";
import { circularDistance } from "@/domain/geo/bearing";

const rect = (w: number, h: number, rotDeg = 0): Ring => {
  const r = (rotDeg * Math.PI) / 180;
  const pts: [number, number][] = [[0, 0], [w, 0], [w, h], [0, h]];
  return pts.map(([x, y]) => [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)]);
};
const near = (a: number, b: number, tol = 0.5) => circularDistance(a, b) <= tol;

describe("façades", () => {
  it("a 60×30 rectangle has four façades facing N, E, S, W with the long sides first", () => {
    const f = facades(rect(60, 30));
    expect(f).toHaveLength(4);
    expect(near(f[0]!.bearing, 0) || near(f[0]!.bearing, 180)).toBe(true);
    expect(f[0]!.lengthFt).toBeCloseTo(60, 6);
  });
  it("works for clockwise and counter-clockwise rings alike", () => {
    const cw = [...rect(60, 30)].reverse();
    expect(signedArea(cw)).toBeLessThan(0);
    const a = facades(rect(60, 30)).map((x) => Math.round(x.bearing)).sort((p, q) => p - q);
    const b = facades(cw).map((x) => Math.round(x.bearing)).sort((p, q) => p - q);
    expect(a).toEqual(b);
  });
  it("rotated footprints rotate their façades", () => {
    const f = facades(rect(60, 30, -30)); // rotate 30° clockwise in a +y-north frame
    expect(f.some((x) => near(x.bearing, 30))).toBe(true);
    expect(f.some((x) => near(x.bearing, 120))).toBe(true);
  });
  it("an L-shaped house merges both south-facing walls into one façade", () => {
    const L: Ring = [[0, 0], [60, 0], [60, 20], [30, 20], [30, 50], [0, 50]];
    const f = facades(L);
    const south = f.find((x) => near(x.bearing, 180))!;
    expect(south.lengthFt).toBeCloseTo(60, 6);
    const north = f.find((x) => near(x.bearing, 0))!;
    expect(north.edges).toBe(2);
    expect(north.lengthFt).toBeCloseTo(60, 6); // 30 (top of the wing) + 30 (top of the base)
  });
  it("simplification removes digitizing noise but keeps corners", () => {
    const noisy: Ring = [[0, 0], [30, 0.3], [60, 0], [60, 30], [0, 30]];
    expect(simplifyRing(noisy)).toHaveLength(4);
  });
});

describe("frontage candidates", () => {
  const house = facades(rect(50, 30));
  it("one street to the south → south façade estimated, with an uncertainty band", () => {
    const r = frontageCandidates(house, { towardStreets: [178] });
    expect(r.status).toBe("estimated");
    expect(near(r.best!.bearing, 180)).toBe(true);
    expect(r.uncertaintyDeg).toBeGreaterThan(0);
  });
  it("no street evidence → never guesses from the longest wall", () => {
    const r = frontageCandidates(house, { towardStreets: [] });
    expect(r.status).not.toBe("estimated");
    expect(r.best).toBeNull();
    expect(r.flags).toContain("no_street_evidence");
  });
  it("corner lot (streets south and east) → ambiguous, both façades listed", () => {
    const r = frontageCandidates(house, { towardStreets: [180, 90] });
    expect(r.status).toBe("ambiguous");
    expect(r.flags).toContain("corner_lot");
    expect(r.candidates.slice(0, 2).map((c) => Math.round(c.bearing)).sort()).toEqual([180, 90].sort());
  });
  it("a person's marked front wall resolves a corner lot to that façade", () => {
    const r = frontageCandidates(house, { towardStreets: [180, 90], markedFront: 92 });
    expect(r.candidates[0]!.reasons).toContain("matches the front wall marked by a person");
    expect(near(r.candidates[0]!.bearing, 90)).toBe(true);
  });
  it("a near-square footprint widens the uncertainty", () => {
    const sq = frontageCandidates(facades(rect(40, 40)), { towardStreets: [180] });
    const long = frontageCandidates(facades(rect(80, 30)), { towardStreets: [180] });
    expect(sq.flags).toContain("square_footprint");
    expect(sq.uncertaintyDeg!).toBeGreaterThan(long.uncertaintyDeg!);
  });
  it("empty footprint → unknown", () => {
    expect(frontageCandidates([], { towardStreets: [180] }).status).toBe("unknown");
  });
});
