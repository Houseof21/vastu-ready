/**
 * Frontage assessment from GIS geometry (pure; no network).
 *
 * Takes a building footprint and the nearby street centerlines in one projected
 * frame (+x east, +y grid north, feet), finds the building's real façades, and
 * ranks them as frontage candidates using each adjacent street separately, so a
 * corner lot shows up as two credible fronts instead of being forced into one.
 * Bearings are returned in TRUE north (grid bearing + convergence).
 *
 * Frontage is NOT the entrance: the result never claims a door direction.
 */
import { facades, frontageCandidates, type FrontageResult, type Ring } from "@/domain/geo/facade";
import { gridBearing, gridToTrue, resolveSector, type SectorResolution } from "@/domain/geo/bearing";
import { nearestOnPaths, ringCentroid, type Pt } from "./geometry";

export type StreetGeom = { name: string | null; paths: Pt[][] };

export type FrontageAssessment = FrontageResult & {
  /** True-north version of the best bearing (when estimated). */
  trueBearing: number | null;
  sector: SectorResolution;
  convergenceDeg: number;
  /** Streets used as evidence, nearest first. */
  streetsUsed: { name: string | null; distanceFt: number; towardTrue: number }[];
  /** Where the "toward the street" hint came from. */
  evidenceKind: "street_centerlines" | "geocode_point" | "parcel_centroid" | "none";
};

const STREET_REACH_FT = 160;

export function assessFrontage(input: {
  footprint: Ring;
  streets: StreetGeom[];
  /** Used only when no street centerline is within reach (weaker evidence). */
  fallbackToward?: { point: Pt; kind: "geocode_point" | "parcel_centroid" } | null;
  convergenceDeg: number;
  /** Extra ± degrees for coarse inputs (e.g. national footprints with no roads). */
  extraUncertaintyDeg?: number;
}): FrontageAssessment {
  const centroid = ringCentroid(input.footprint);
  const fs = facades(input.footprint);

  // One "toward" bearing per street within reach (closest point on each street).
  const perStreet = input.streets
    .map((s) => {
      const n = nearestOnPaths(centroid, s.paths);
      if (!n) return null;
      const g = gridBearing(n.point[0] - centroid[0], n.point[1] - centroid[1]);
      return g == null ? null : { name: s.name, distanceFt: n.distance, towardGrid: g };
    })
    .filter((x): x is NonNullable<typeof x> => x != null && x.distanceFt <= STREET_REACH_FT)
    .sort((a, b) => a.distanceFt - b.distanceFt);

  // Merge segments of the same street (same name, similar direction).
  const merged: typeof perStreet = [];
  for (const s of perStreet) {
    if (!merged.some((m) => m.name && m.name === s.name && Math.abs(((m.towardGrid - s.towardGrid + 540) % 360) - 180) < 30)) merged.push(s);
  }

  let evidenceKind: FrontageAssessment["evidenceKind"] = merged.length ? "street_centerlines" : "none";
  let towardStreets = merged.map((s) => s.towardGrid);
  if (!towardStreets.length && input.fallbackToward) {
    const p = input.fallbackToward.point;
    const g = gridBearing(p[0] - centroid[0], p[1] - centroid[1]);
    if (g != null) {
      towardStreets = [g];
      evidenceKind = input.fallbackToward.kind;
    }
  }

  // nearer streets are more likely the frontage: relevance = nearest distance / distance
  const dMin = merged[0]?.distanceFt ?? 1;
  const streetWeights = merged.length ? merged.map((m) => Math.min(1, Math.max(5, dMin) / Math.max(5, m.distanceFt))) : undefined;
  const r = frontageCandidates(fs, { towardStreets, streetWeights });
  const toTrue = (b: number) => gridToTrue(b, input.convergenceDeg);
  const candidates = r.candidates.map((c) => ({ ...c, bearing: toTrue(c.bearing) }));
  const best = r.best ? { ...r.best, bearing: toTrue(r.best.bearing) } : null;
  const weak = evidenceKind === "geocode_point" || evidenceKind === "parcel_centroid";
  const uncertaintyDeg = r.uncertaintyDeg == null ? null : Math.min(45, r.uncertaintyDeg + (input.extraUncertaintyDeg ?? 0) + (weak ? 10 : 0));
  const trueBearing = best ? best.bearing : null;
  return {
    ...r,
    best,
    candidates,
    uncertaintyDeg,
    trueBearing,
    sector: resolveSector(trueBearing == null || uncertaintyDeg == null ? null : { bearing: trueBearing, halfWidth: uncertaintyDeg }),
    convergenceDeg: input.convergenceDeg,
    streetsUsed: merged.map((s) => ({ name: s.name, distanceFt: Math.round(s.distanceFt), towardTrue: toTrue(s.towardGrid) })),
    evidenceKind,
  };
}
