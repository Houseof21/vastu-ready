import { describe, expect, it } from "vitest";
import {
  NC_STATE_PLANE, circularDistance, displayBearing, distanceToBoundary, gridBearing, gridConvergence, gridToTrue,
  initialBearing, intervalWithin, magneticToTrue, normDeg, resolveSector, sectorCenter, sectorOf, sectorsCovering, signedDelta,
} from "@/domain/geo/bearing";

describe("bearing basics", () => {
  it("normalizes into [0, 360)", () => {
    expect(normDeg(360)).toBe(0);
    expect(normDeg(-1)).toBe(359);
    expect(normDeg(725)).toBe(5);
    expect(normDeg(-720)).toBe(0);
  });
  it("circular differences cross 359/0 correctly", () => {
    expect(circularDistance(359, 1)).toBe(2);
    expect(signedDelta(359, 1)).toBe(2);
    expect(signedDelta(1, 359)).toBe(-2);
    expect(circularDistance(10, 190)).toBe(180);
  });
  it("grid vectors: +y is north, +x is east", () => {
    expect(gridBearing(0, 1)).toBe(0);
    expect(gridBearing(1, 0)).toBe(90);
    expect(gridBearing(0, -1)).toBe(180);
    expect(gridBearing(-1, 0)).toBe(270);
    expect(gridBearing(0, 0)).toBeNull();
  });
  it("great-circle initial bearing on lat/lng (not planar lat/lng angles)", () => {
    expect(initialBearing(35.78, -78.64, 35.79, -78.64)).toBeCloseTo(0, 6);
    expect(initialBearing(35.78, -78.64, 35.78, -78.63)!).toBeCloseTo(90, 1);
    // planar atan2 on raw degrees would give 45°; on the sphere a 0.01° lng step is shorter than 0.01° lat
    const b = initialBearing(35.78, -78.64, 35.79, -78.63)!;
    expect(b).toBeGreaterThan(38);
    expect(b).toBeLessThan(40);
  });
});

describe("grid convergence (NC State Plane)", () => {
  it("is ~0.21° in Raleigh (east of the -79° central meridian) and zero on it", () => {
    expect(gridConvergence(NC_STATE_PLANE, -79)).toBeCloseTo(0, 9);
    expect(gridConvergence(NC_STATE_PLANE, -78.64)).toBeCloseTo(0.21, 2);
    expect(gridConvergence(NC_STATE_PLANE, -84)).toBeLessThan(-2.5); // far west NC: ~ -2.9°
  });
  it("true = grid + convergence, wrapping at 360", () => {
    expect(gridToTrue(359.9, 0.21)).toBeCloseTo(0.11, 6);
    expect(gridToTrue(90, -0.5)).toBe(89.5);
  });
});

describe("magnetic bearings need an explicit declination source", () => {
  it("refuses to convert without one", () => {
    expect(magneticToTrue({ bearing: 90, declinationDeg: null, declinationSource: null })).toBeNull();
    expect(magneticToTrue({ bearing: 90, declinationDeg: -8.6, declinationSource: null })).toBeNull();
    expect(magneticToTrue({ bearing: 90, declinationDeg: -8.6, declinationSource: "NOAA WMM 2025, entered by user" })).toBeCloseTo(81.4, 6);
  });
});

describe("8- and 16-sector mapping", () => {
  it("every cardinal and intercardinal center maps to itself", () => {
    for (const s of ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const) expect(sectorOf(sectorCenter(s))).toBe(s);
    expect(sectorOf(sectorCenter("ENE", 16), 16)).toBe("ENE");
  });
  it("boundaries are half-open: exactly 22.5° is NE, 337.5° is N, 359.99 is N", () => {
    expect(sectorOf(22.4999)).toBe("N");
    expect(sectorOf(22.5)).toBe("NE");
    expect(sectorOf(337.5)).toBe("N");
    expect(sectorOf(337.4999)).toBe("NW");
    expect(sectorOf(359.99)).toBe("N");
    expect(sectorOf(11.25, 16)).toBe("NNE");
    expect(sectorOf(11.2499, 16)).toBe("N");
  });
  it("distance to the nearest boundary", () => {
    expect(distanceToBoundary(0)).toBeCloseTo(22.5, 9);
    expect(distanceToBoundary(22.5)).toBeCloseTo(0, 9);
    expect(distanceToBoundary(0, 16)).toBeCloseTo(11.25, 9);
  });
});

describe("intervals never round into a sector", () => {
  it("an interval wholly inside one sector is confirmed", () => {
    expect(resolveSector({ bearing: 90, halfWidth: 10 })).toMatchObject({ status: "confirmed", sector: "E" });
  });
  it("an interval touching a boundary is ambiguous with both candidates", () => {
    expect(resolveSector({ bearing: 20, halfWidth: 5 })).toEqual({ status: "ambiguous", sector: null, candidates: ["N", "NE"] });
    expect(resolveSector({ bearing: 0, halfWidth: 22.5 })).toEqual({ status: "ambiguous", sector: null, candidates: ["N", "NE"] });
  });
  it("crosses 359/0 and lists all sectors a wide interval spans", () => {
    expect(sectorsCovering({ bearing: 340, halfWidth: 10 })).toEqual(["NW", "N"]);
    expect(sectorsCovering({ bearing: 90, halfWidth: 60 })).toEqual(["NE", "E", "SE"]);
    expect(sectorsCovering({ bearing: 0, halfWidth: 200 })).toHaveLength(8);
  });
  it("unknown input stays unknown", () => {
    expect(resolveSector(null).status).toBe("unknown");
    expect(resolveSector({ bearing: NaN, halfWidth: 2 }).status).toBe("unknown");
  });
  it("a required-facing check is uncertain when the interval straddles an accepted boundary", () => {
    expect(intervalWithin({ bearing: 45, halfWidth: 10 }, ["NE"])).toBe("yes");
    expect(intervalWithin({ bearing: 25, halfWidth: 5 }, ["NE"])).toBe("uncertain");
    expect(intervalWithin({ bearing: 25, halfWidth: 5 }, ["N", "NE"])).toBe("yes");
    expect(intervalWithin({ bearing: 180, halfWidth: 5 }, ["N", "NE", "E"])).toBe("no");
  });
  it("display precision follows the uncertainty", () => {
    expect(displayBearing({ bearing: 87.34, halfWidth: 12 })).toBe("85° ± 10°");
    expect(displayBearing({ bearing: 87.34, halfWidth: 3 })).toBe("87° ± 3°");
  });
});
