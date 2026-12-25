/**
 * True-north bearing math (pure, deterministic, unit-tested).
 *
 * Conventions (shown in the UI and docs):
 * - A bearing is degrees clockwise from TRUE north, normalized to [0, 360).
 * - Facing / entrance bearings are the OUTWARD direction: the way you look when
 *   you stand in the doorway and walk out.
 * - Sector k covers the half-open interval [center − w/2, center + w/2), so a
 *   bearing exactly on a boundary belongs to the clockwise sector (e.g. 22.5° is
 *   NE, not N, in the 8-sector scheme). A bearing with uncertainty is only ever
 *   "confirmed" in a sector when the WHOLE uncertainty interval lies inside it.
 * - Magnetic bearings are never treated as true; they need a declination that
 *   came from a validated source (we don't compute one silently).
 */
import type { Cardinal8 } from "@/domain/types";

export function normDeg(deg: number): number {
  if (!Number.isFinite(deg)) return NaN;
  const r = ((deg % 360) + 360) % 360;
  return r === 360 ? 0 : r;
}

/** Signed smallest difference b − a in (−180, 180]. */
export function signedDelta(a: number, b: number): number {
  const d = normDeg(b - a);
  return d > 180 ? d - 360 : d;
}

/** Absolute smallest difference in [0, 180]. */
export function circularDistance(a: number, b: number): number {
  return Math.abs(signedDelta(a, b));
}

const R = Math.PI / 180;

/**
 * Initial great-circle bearing (true north) from point 1 to point 2, given in
 * WGS84 lat/lng degrees. Uses the spherical formula: for the sub-kilometre
 * distances inside one parcel the difference from the ellipsoidal (Vincenty)
 * bearing is far below a hundredth of a degree, well under any source's own
 * precision.
 */
export function initialBearing(lat1: number, lng1: number, lat2: number, lng2: number): number | null {
  if (lat1 === lat2 && lng1 === lng2) return null;
  const φ1 = lat1 * R;
  const φ2 = lat2 * R;
  const Δλ = (lng2 - lng1) * R;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return normDeg(Math.atan2(y, x) / R);
}

/** Lambert Conformal Conic (2 standard parallels) parameters, e.g. a State Plane zone. */
export type LambertConic = {
  id: string;
  centralMeridian: number;
  standardParallel1: number;
  standardParallel2: number;
};

/** NAD83 North Carolina State Plane (EPSG:2264 / Esri 102719, US feet). */
export const NC_STATE_PLANE: LambertConic = {
  id: "EPSG:2264",
  centralMeridian: -79,
  standardParallel1: 34.333333333333336,
  standardParallel2: 36.166666666666664,
};

/** Cone constant n for a 2-parallel Lambert conic (spherical approximation; exact to ~1e-4°). */
export function coneConstant(p: LambertConic): number {
  const φ1 = p.standardParallel1 * R;
  const φ2 = p.standardParallel2 * R;
  if (Math.abs(φ1 - φ2) < 1e-12) return Math.sin(φ1);
  return (
    Math.log(Math.cos(φ1) / Math.cos(φ2)) /
    Math.log(Math.tan(Math.PI / 4 + φ2 / 2) / Math.tan(Math.PI / 4 + φ1 / 2))
  );
}

/**
 * Grid convergence γ (degrees) at a longitude, signed so that
 * true bearing = grid bearing + γ. East of the central meridian γ > 0: grid
 * north there lies γ degrees clockwise (east) of true north.
 */
export function gridConvergence(p: LambertConic, lng: number): number {
  return coneConstant(p) * (lng - p.centralMeridian);
}

/** Convert a bearing measured on a projected grid (+y = grid north) to true north. */
export function gridToTrue(gridBearing: number, convergenceDeg: number): number {
  return normDeg(gridBearing + convergenceDeg);
}

/** Bearing of a vector in a projected frame (dx = east/grid-x, dy = north/grid-y). */
export function gridBearing(dx: number, dy: number): number | null {
  if (dx === 0 && dy === 0) return null;
  return normDeg(Math.atan2(dx, dy) / R);
}

export type MagneticReading = { bearing: number; declinationDeg: number | null; declinationSource: string | null };

/**
 * Magnetic → true. Returns null unless a declination AND its source are given:
 * we never assume one, because a wrong declination silently shifts every result.
 */
export function magneticToTrue(m: MagneticReading): number | null {
  if (m.declinationDeg == null || !m.declinationSource) return null;
  return normDeg(m.bearing + m.declinationDeg);
}

// ---------------------------------------------------------------------------
// Sectors
// ---------------------------------------------------------------------------

export type SectorScheme = 8 | 16;

export const SECTORS_8: readonly Cardinal8[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const SECTORS_16 = [
  "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
  "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
] as const;
export type Sector16 = (typeof SECTORS_16)[number];
export type Sector = Cardinal8 | Sector16;

export function sectorWidth(scheme: SectorScheme): number {
  return 360 / scheme;
}

function labels(scheme: SectorScheme): readonly string[] {
  return scheme === 8 ? SECTORS_8 : SECTORS_16;
}

/** Sector index of a bearing: half-open [c − w/2, c + w/2), boundary goes clockwise. */
export function sectorIndex(bearing: number, scheme: SectorScheme): number {
  const w = sectorWidth(scheme);
  return Math.floor(normDeg(bearing + w / 2) / w) % scheme;
}

export function sectorOf(bearing: number, scheme: SectorScheme = 8): Sector {
  return labels(scheme)[sectorIndex(bearing, scheme)] as Sector;
}

export function sectorCenter(sector: Sector, scheme: SectorScheme = 8): number {
  const i = labels(scheme).indexOf(sector);
  if (i < 0) throw new Error(`Unknown sector ${sector} for ${scheme}-sector scheme`);
  return i * sectorWidth(scheme);
}

/** Distance (°) from a bearing to the nearest sector boundary. */
export function distanceToBoundary(bearing: number, scheme: SectorScheme = 8): number {
  const w = sectorWidth(scheme);
  const off = normDeg(bearing + w / 2) % w;
  return Math.min(off, w - off);
}

/** A bearing with a symmetric uncertainty (± halfWidth degrees). */
export type BearingInterval = { bearing: number; halfWidth: number };

/** Every sector the interval touches, in clockwise order starting at the lower edge. */
export function sectorsCovering(iv: BearingInterval, scheme: SectorScheme = 8): Sector[] {
  const w = sectorWidth(scheme);
  if (iv.halfWidth >= 180) return [...labels(scheme)] as Sector[];
  const lo = normDeg(iv.bearing - Math.max(0, iv.halfWidth));
  const span = 2 * Math.max(0, iv.halfWidth);
  const out: Sector[] = [];
  const first = sectorIndex(lo, scheme);
  // walk boundaries from lo until we've covered the span
  const startOff = normDeg(lo + w / 2) % w; // how far lo is past its sector's lower boundary
  let covered = w - startOff; // degrees until the next boundary
  out.push(labels(scheme)[first] as Sector);
  let idx = first;
  while (covered <= span && out.length < scheme) {
    idx = (idx + 1) % scheme;
    out.push(labels(scheme)[idx] as Sector);
    covered += w;
  }
  return out;
}

export type SectorResolution =
  | { status: "confirmed"; sector: Sector; candidates: Sector[] }
  | { status: "ambiguous"; sector: null; candidates: Sector[] }
  | { status: "unknown"; sector: null; candidates: [] };

/**
 * Resolve an interval to a sector. Only "confirmed" when the whole interval is
 * inside one sector; an interval touching a boundary is "ambiguous" with every
 * candidate listed. Never rounds an uncertain bearing into a sector.
 */
export function resolveSector(iv: BearingInterval | null, scheme: SectorScheme = 8): SectorResolution {
  if (!iv || !Number.isFinite(iv.bearing) || !Number.isFinite(iv.halfWidth) || iv.halfWidth < 0) {
    return { status: "unknown", sector: null, candidates: [] };
  }
  const candidates = sectorsCovering(iv, scheme);
  if (candidates.length === 1) return { status: "confirmed", sector: candidates[0]!, candidates };
  return { status: "ambiguous", sector: null, candidates };
}

/** Does the interval sit entirely inside one of the accepted sectors? */
export function intervalWithin(iv: BearingInterval, accepted: Sector[], scheme: SectorScheme = 8): "yes" | "no" | "uncertain" {
  const c = sectorsCovering(iv, scheme);
  const inside = c.filter((s) => accepted.includes(s)).length;
  if (inside === c.length) return "yes";
  if (inside === 0) return "no";
  return "uncertain";
}

/** Round a bearing to a precision that matches its uncertainty (no fake decimals). */
export function displayBearing(iv: BearingInterval): string {
  const step = iv.halfWidth >= 10 ? 5 : iv.halfWidth >= 2 ? 1 : 0.5;
  const b = normDeg(Math.round(iv.bearing / step) * step);
  const h = Math.max(step, Math.round(iv.halfWidth / step) * step);
  return `${b}° ± ${h}°`;
}
