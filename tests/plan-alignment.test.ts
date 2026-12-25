import { describe, expect, it } from "vitest";
import {
  applyTransform, bearingOfPlanVector, derivedKey, fromControlPoints, fromManualRotation, fromNorthArrow, transformsConflict,
  type ImgPt, type WorldPt,
} from "@/domain/plan/transform";
import { DEFAULT_ZONE_METHOD, floorReference, roomZoneOverlap } from "@/domain/plan/zones";
import { circularDistance } from "@/domain/geo/bearing";

const close = (a: number, b: number, tol = 0.01) => expect(circularDistance(a, b)).toBeLessThanOrEqual(tol);

/** Build a synthetic plan: world points → image via a known rotation/mirror/scale. */
function toImage(w: WorldPt, upBearing: number, mirrored: boolean, pxPerFt: number): ImgPt {
  // inverse of world = R(θ)·M·[u, −v]
  const t = (upBearing * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  // inverse clockwise rotation = counter-clockwise by θ
  let x = (w[0] * c - w[1] * s) * pxPerFt;
  const y = (w[0] * s + w[1] * c) * pxPerFt;
  if (mirrored) x = -x;
  return [x, -y];
}

describe("north arrow", () => {
  it("arrow pointing straight up → up is north; a door arrow pointing right faces east", () => {
    const t = fromNorthArrow({ du: 0, dv: -1 })!;
    close(t.upBearing, 0);
    close(bearingOfPlanVector(t, 1, 0)!, 90);
    close(bearingOfPlanVector(t, 0, 1)!, 180);
  });
  it("arrow pointing right on the image → plan-up faces west (270°)", () => {
    const t = fromNorthArrow({ du: 1, dv: 0 })!;
    close(t.upBearing, 270);
    close(bearingOfPlanVector(t, 0, -1)!, 270);
    close(bearingOfPlanVector(t, 1, 0)!, 0); // the arrow itself is north
  });
  it("is uncertain until handedness is confirmed, and never invents a scale", () => {
    const t = fromNorthArrow({ du: 0, dv: -1 })!;
    expect(t.status).toBe("uncertain");
    expect(t.flags).toContain("handedness_unverified");
    expect(t.scale).toBeNull();
    expect(fromNorthArrow({ du: 0, dv: -1 }, { handednessConfirmed: true })!.status).toBe("aligned");
    expect(fromNorthArrow({ du: 0, dv: 0 })).toBeNull();
  });
  it("a mirrored plan flips east and west", () => {
    const t = fromNorthArrow({ du: 0, dv: -1 }, { mirrored: true, handednessConfirmed: true })!;
    close(bearingOfPlanVector(t, 1, 0)!, 270);
  });
});

describe("control points", () => {
  const world: WorldPt[] = [[0, 0], [52, 0], [52, 34], [18, 34], [0, 20]];
  for (const [up, mirrored] of [[0, false], [37, false], [212.5, false], [123, true]] as const) {
    it(`recovers rotation ${up}° ${mirrored ? "(mirrored)" : ""} with ~zero residual from ≥3 points`, () => {
      const pairs = world.map((w) => ({ img: toImage(w, up, mirrored, 9), world: w }));
      const t = fromControlPoints(pairs, { scaleIsMeasured: true })!;
      close(t.upBearing, up, 1e-6);
      expect(t.mirrored).toBe(mirrored);
      if (mirrored) expect(t.flags).toContain("mirror_detected");
      expect(t.residual!).toBeLessThan(1e-6);
      expect(t.scale!).toBeCloseTo(1 / 9, 9);
      expect(t.status).toBe("aligned");
      const p = applyTransform(t, pairs[2]!.img);
      expect(p[0]).toBeCloseTo(52, 6);
      expect(p[1]).toBeCloseTo(34, 6);
    });
  }
  it("two points fix rotation but can't check fit or handedness", () => {
    const pairs = world.slice(0, 2).map((w) => ({ img: toImage(w, 30, false, 5), world: w }));
    const t = fromControlPoints(pairs)!;
    close(t.upBearing, 30, 1e-6);
    expect(t.status).toBe("uncertain");
    expect(t.flags).toEqual(expect.arrayContaining(["two_points_only", "handedness_unverified", "no_scale"]));
    expect(t.residual).toBeNull();
  });
  it("a bad landmark shows up as a high residual, not a confident alignment", () => {
    const pairs = world.map((w) => ({ img: toImage(w, 30, false, 5), world: w }));
    pairs[3] = { ...pairs[3]!, world: [pairs[3]!.world[0] + 15, pairs[3]!.world[1] - 9] };
    const t = fromControlPoints(pairs, { scaleIsMeasured: true })!;
    expect(t.flags).toContain("high_residual");
    expect(t.status).toBe("uncertain");
    expect(t.rotationUncertaintyDeg).toBeGreaterThan(5);
  });
  it("needs at least two usable points", () => {
    expect(fromControlPoints([{ img: [0, 0], world: [0, 0] }])).toBeNull();
  });
  it("flags a conflict between a north arrow and landmarks", () => {
    const pairs = world.map((w) => ({ img: toImage(w, 90, false, 5), world: w }));
    const fromPts = fromControlPoints(pairs)!;
    const arrowSaysUpIsNorth = fromNorthArrow({ du: 0, dv: -1 }, { handednessConfirmed: true })!;
    expect(transformsConflict(fromPts, arrowSaysUpIsNorth)).toBe(true);
    expect(transformsConflict(fromPts, fromManualRotation(91, { uncertaintyDeg: 5 }))).toBe(false);
  });
});

describe("invalidation keys", () => {
  it("change when the transform, geometry or rule version changes", () => {
    const t = fromManualRotation(30);
    const k = derivedKey(t, [[0, 0], [1, 1]], "pack-1");
    expect(derivedKey(t, [[0, 0], [1, 1]], "pack-1")).toBe(k);
    expect(derivedKey(fromManualRotation(31), [[0, 0], [1, 1]], "pack-1")).not.toBe(k);
    expect(derivedKey(t, [[0, 0], [1, 2]], "pack-1")).not.toBe(k);
    expect(derivedKey(t, [[0, 0], [1, 1]], "pack-2")).not.toBe(k);
    expect(derivedKey(null, [[0, 0]], "pack-1")).toContain("pack-1");
  });
});

describe("room zone overlap", () => {
  // a 100×100 px floor, image center (50,50); plan aligned up = north
  const t = fromNorthArrow({ du: 0, dv: -1 }, { handednessConfirmed: true })!;
  const floor = floorReference([[0, 0], [100, 0], [100, 100], [0, 100]])!;
  it("floor reference is the centroid and √area", () => {
    expect(floor.center[0]).toBeCloseTo(50, 9);
    expect(floor.size).toBeCloseTo(100, 9);
  });
  it("a room in the top-right corner is NE when up is north", () => {
    const r = roomZoneOverlap([[80, 0], [100, 0], [100, 20], [80, 20]], t, floor.center, floor.size)!;
    expect(r.dominant).toBe("NE");
    expect(r.spans).toBe(false);
  });
  it("the same room is SW when the plan's up actually points south", () => {
    const south = fromNorthArrow({ du: 0, dv: 1 }, { handednessConfirmed: true })!;
    expect(roomZoneOverlap([[80, 0], [100, 0], [100, 20], [80, 20]], south, floor.center, floor.size)!.dominant).toBe("SW");
  });
  it("a long room across the top spans NW, N and NE instead of being forced into one", () => {
    const r = roomZoneOverlap([[0, 0], [100, 0], [100, 25], [0, 25]], t, floor.center, floor.size)!;
    expect(r.spans).toBe(true);
    expect(r.dominant).toBeNull();
    expect(Object.keys(r.shares).sort()).toEqual(["N", "NE", "NW"]);
    const total = Object.values(r.shares).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(1, 2);
    expect(r.shares.NE).toBeCloseTo(r.shares.NW!, 2); // symmetric
  });
  it("a small room at the center is in the central zone", () => {
    const r = roomZoneOverlap([[45, 45], [55, 45], [55, 55], [45, 55]], t, floor.center, floor.size)!;
    expect(r.dominant).toBe("CENTER");
  });
  it("16-sector method splits finer", () => {
    const r = roomZoneOverlap([[93, 0], [100, 0], [100, 7], [93, 7]], t, floor.center, floor.size, { ...DEFAULT_ZONE_METHOD, scheme: 16 })!;
    expect(r.dominant).toBe("NE");
  });
  it("no alignment → no zones (layout can still be used elsewhere)", () => {
    expect(roomZoneOverlap([[80, 0], [100, 0], [100, 20], [80, 20]], null, floor.center, floor.size)).toBeNull();
  });
  it("square feet only with a measured scale", () => {
    expect(roomZoneOverlap([[80, 0], [100, 0], [100, 20], [80, 20]], t, floor.center, floor.size)!.areaSqFt).toBeNull();
  });
});
