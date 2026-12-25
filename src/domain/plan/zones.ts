/**
 * Room → directional-zone overlap (pure, tested).
 *
 * A room is a polygon on the plan. After the plan is aligned to true north we
 * measure how much of the room's AREA falls in each directional zone around a
 * chosen center, instead of forcing one zone from the room's centroid. A room
 * that straddles zones is reported as spanning them.
 *
 * Methodology parameters (center reference, 8 vs 16 sectors, size of the central
 * zone, the dominance threshold) are explicit inputs, recorded with the result,
 * and are NOT practitioner-validated defaults — see the rule-pack review status.
 * Percentages are scale-free, so they work without a measured plan scale; areas
 * in square feet are only returned when the transform has a real scale.
 */
import type { SectorScheme } from "@/domain/geo/bearing";
import { SECTORS_16, SECTORS_8, sectorWidth } from "@/domain/geo/bearing";
import { applyTransform, type ImgPt, type PlanTransform, type WorldPt } from "./transform";

export type ZoneMethod = {
  scheme: SectorScheme;
  /** Radius of the central zone as a fraction of the floor's characteristic size (√area). 0 = no central zone. */
  centerFraction: number;
  /** A room "is in" a zone only if at least this share of its area is there. */
  dominance: number;
  centerReference: "floor" | "building" | "parcel";
};

export const DEFAULT_ZONE_METHOD: ZoneMethod = { scheme: 8, centerFraction: 1 / 6, dominance: 0.6, centerReference: "floor" };

type P = [number, number];

function area(poly: P[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]!;
    const [x2, y2] = poly[(i + 1) % poly.length]!;
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

/** Sutherland–Hodgman: clip any simple polygon by a CONVEX clip polygon (CCW). */
function clip(subject: P[], clipPoly: P[]): P[] {
  let out = subject;
  for (let i = 0; i < clipPoly.length && out.length; i++) {
    const a = clipPoly[i]!;
    const b = clipPoly[(i + 1) % clipPoly.length]!;
    const inside = (p: P) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-12;
    const cross = (p: P, q: P): P => {
      const a1 = b[1] - a[1];
      const b1 = a[0] - b[0];
      const c1 = a1 * a[0] + b1 * a[1];
      const a2 = q[1] - p[1];
      const b2 = p[0] - q[0];
      const c2 = a2 * p[0] + b2 * p[1];
      const det = a1 * b2 - a2 * b1;
      if (Math.abs(det) < 1e-15) return p;
      return [(b2 * c1 - b1 * c2) / det, (a1 * c2 - a2 * c1) / det];
    };
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const cur = input[j]!;
      const prev = input[(j - 1 + input.length) % input.length]!;
      if (inside(cur)) {
        if (!inside(prev)) out.push(cross(prev, cur));
        out.push(cur);
      } else if (inside(prev)) out.push(cross(prev, cur));
    }
  }
  return out;
}

const D = Math.PI / 180;
const dirVec = (bearing: number, r: number): P => [Math.sin(bearing * D) * r, Math.cos(bearing * D) * r];

/** Convex wedge (CCW) from bearing a clockwise to bearing b, out to radius r. Width ≤ 90°. */
function wedge(a: number, b: number, r: number): P[] {
  const mid = (a + b) / 2;
  // CCW order in an east/north frame: origin → b edge → mid → a edge
  return [[0, 0], dirVec(b, r), dirVec(mid, r * 1.5), dirVec(a, r)];
}

function circle(r: number, n = 48): P[] {
  const pts: P[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 2 * Math.PI;
    pts.push([Math.cos(t) * r, Math.sin(t) * r]);
  }
  return pts; // CCW
}

export type ZoneOverlap = {
  /** Share of the room's area in each zone (0..1), only zones with a share > 0.5%. */
  shares: Record<string, number>;
  /** The zone holding ≥ method.dominance of the area, or null when the room spans zones. */
  dominant: string | null;
  spans: boolean;
  areaSqFt: number | null;
  method: ZoneMethod;
};

/**
 * Zone shares for one room. `center` is the chosen reference point and `floorSize`
 * the floor's characteristic size (√area), both in IMAGE coordinates.
 * Returns null without an alignment: direction-based results need true north.
 */
export function roomZoneOverlap(
  room: ImgPt[],
  t: PlanTransform | null,
  center: ImgPt,
  floorSize: number,
  method: ZoneMethod = DEFAULT_ZONE_METHOD,
): ZoneOverlap | null {
  if (!t || room.length < 3 || !(floorSize > 0)) return null;
  const w0 = applyTransform(t, center);
  const toLocal = (p: ImgPt): P => {
    const w = applyTransform(t, p);
    return [w[0] - w0[0], w[1] - w0[1]];
  };
  let poly = room.map(toLocal);
  // ensure CCW for consistent clipping
  let s = 0;
  for (let i = 0; i < poly.length; i++) s += poly[i]![0] * poly[(i + 1) % poly.length]![1] - poly[(i + 1) % poly.length]![0] * poly[i]![1];
  if (s < 0) poly = poly.reverse();
  const total = area(poly);
  if (total <= 0) return null;
  const unit = t.scale ?? 1;
  const reach = Math.max(...poly.map(([x, y]) => Math.hypot(x, y))) * 2 + floorSize * unit * 4;
  const rc = method.centerFraction * floorSize * unit;
  const centerPoly = rc > 0 ? circle(rc) : null;
  const shares: Record<string, number> = {};
  let inCenter = 0;
  if (centerPoly) {
    inCenter = area(clip(poly, centerPoly));
    if (inCenter / total > 0.005) shares.CENTER = inCenter / total;
  }
  const w = sectorWidth(method.scheme);
  const labels = method.scheme === 8 ? SECTORS_8 : SECTORS_16;
  labels.forEach((label, i) => {
    const c = i * w;
    const part = clip(poly, wedge(c - w / 2, c + w / 2, reach));
    let a = area(part);
    if (centerPoly && a > 0) a -= area(clip(part, centerPoly));
    if (a / total > 0.005) shares[label] = a / total;
  });
  // normalize tiny numeric drift
  const sum = Object.values(shares).reduce((x, y) => x + y, 0) || 1;
  for (const k of Object.keys(shares)) shares[k] = Math.round((shares[k]! / sum) * 1000) / 1000;
  const top = Object.entries(shares).sort((a, b) => b[1] - a[1])[0];
  const dominant = top && top[1] >= method.dominance ? top[0] : null;
  return {
    shares,
    dominant,
    spans: dominant == null,
    areaSqFt: t.scale ? Math.round(total) : null,
    method,
  };
}

/** Floor reference helpers in image space: centroid and √area of a floor outline. */
export function floorReference(outline: ImgPt[]): { center: ImgPt; size: number } | null {
  if (outline.length < 3) return null;
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < outline.length; i++) {
    const [x1, y1] = outline[i]!;
    const [x2, y2] = outline[(i + 1) % outline.length]!;
    const f = x1 * y2 - x2 * y1;
    a += f;
    cx += (x1 + x2) * f;
    cy += (y1 + y2) * f;
  }
  if (Math.abs(a) < 1e-9) return null;
  a /= 2;
  return { center: [cx / (6 * a), cy / (6 * a)], size: Math.sqrt(Math.abs(a)) };
}

export type { WorldPt };
