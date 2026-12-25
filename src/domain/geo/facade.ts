/**
 * Building façades and frontage candidates from a footprint (pure, tested).
 *
 * Input footprints are rings in a projected frame in FEET (+x = grid east,
 * +y = grid north). Bearings come out in grid degrees; callers convert to true
 * north with `gridToTrue` + the projection's convergence.
 *
 * What this does NOT do: decide where the front door is. Frontage (which façade
 * the house presents to the street) and the main entrance (which way the door
 * faces when you walk out) are separate facts. A street, a long wall or a roof
 * ridge is evidence for frontage, never proof of the entrance.
 */
import { circularDistance, gridBearing, normDeg } from "./bearing";

export type Pt = [number, number];
export type Ring = Pt[];

function open(ring: Ring): Ring {
  if (ring.length > 1) {
    const [a, b] = [ring[0]!, ring[ring.length - 1]!];
    if (a[0] === b[0] && a[1] === b[1]) return ring.slice(0, -1);
  }
  return ring;
}

/** Signed shoelace area (positive = counter-clockwise in a +y-north frame). */
export function signedArea(ring: Ring): number {
  const r = open(ring);
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const [x1, y1] = r[i]!;
    const [x2, y2] = r[(i + 1) % r.length]!;
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

/**
 * Remove vertices that sit within `tolFt` of the line through their neighbours
 * (digitizing noise), repeating until stable. Explicit tolerance, geometry kept.
 */
export function simplifyRing(ring: Ring, tolFt = 0.75): Ring {
  const r = open(ring).slice();
  let changed = true;
  while (changed && r.length > 3) {
    changed = false;
    for (let i = 0; i < r.length && r.length > 3; i++) {
      const a = r[(i - 1 + r.length) % r.length]!;
      const b = r[i]!;
      const c = r[(i + 1) % r.length]!;
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const dist = len < 1e-9 ? Math.hypot(b[0] - a[0], b[1] - a[1]) : Math.abs((c[0] - a[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (c[1] - a[1])) / len;
      if (dist <= tolFt) {
        r.splice(i, 1);
        changed = true;
        i--;
      }
    }
  }
  return r;
}

export type Facade = {
  /** Outward normal, grid degrees. Length-weighted mean of the walls in this cluster. */
  bearing: number;
  /** Total wall length facing this way (ft). */
  lengthFt: number;
  /** Number of wall segments merged into this façade direction. */
  edges: number;
  /** Spread (°) of the merged walls' normals: how cleanly they agree. */
  spreadDeg: number;
};

/**
 * Façade directions of a footprint: each wall's outward normal, clustered by
 * direction (within `clusterDeg`) and weighted by length. Works for L-shapes,
 * rotated and irregular footprints because it uses the walls themselves rather
 * than an average of the vertices.
 */
export function facades(ring: Ring, opts: { simplifyFt?: number; clusterDeg?: number; minEdgeFt?: number } = {}): Facade[] {
  const r = simplifyRing(ring, opts.simplifyFt ?? 0.75);
  if (r.length < 3) return [];
  const ccw = signedArea(r) > 0;
  const edges: { normal: number; len: number }[] = [];
  for (let i = 0; i < r.length; i++) {
    const [x1, y1] = r[i]!;
    const [x2, y2] = r[(i + 1) % r.length]!;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < (opts.minEdgeFt ?? 2)) continue;
    // outward normal: for a CCW ring the exterior is on the right of travel
    const nx = ccw ? dy : -dy;
    const ny = ccw ? -dx : dx;
    const b = gridBearing(nx, ny);
    if (b != null) edges.push({ normal: b, len });
  }
  const tol = opts.clusterDeg ?? 15;
  const clusters: { sx: number; sy: number; len: number; members: number[] }[] = [];
  for (const e of edges.sort((a, b) => b.len - a.len)) {
    let best = -1;
    let bestD = Infinity;
    clusters.forEach((c, i) => {
      const mean = gridBearing(c.sx, c.sy) ?? 0;
      const d = circularDistance(mean, e.normal);
      if (d <= tol && d < bestD) {
        best = i;
        bestD = d;
      }
    });
    const ux = Math.sin((e.normal * Math.PI) / 180) * e.len;
    const uy = Math.cos((e.normal * Math.PI) / 180) * e.len;
    if (best < 0) clusters.push({ sx: ux, sy: uy, len: e.len, members: [e.normal] });
    else {
      const c = clusters[best]!;
      c.sx += ux;
      c.sy += uy;
      c.len += e.len;
      c.members.push(e.normal);
    }
  }
  return clusters
    .map((c) => {
      const bearing = gridBearing(c.sx, c.sy) ?? 0;
      const spreadDeg = Math.max(0, ...c.members.map((m) => circularDistance(m, bearing)));
      return { bearing, lengthFt: c.len, edges: c.members.length, spreadDeg };
    })
    .sort((a, b) => b.lengthFt - a.lengthFt);
}

/** Evidence about which way the house presents itself. All optional, all independent. */
export type FrontageEvidence = {
  /** Grid bearings from the footprint toward each adjacent street (one per street). */
  towardStreets: number[];
  /** Optional relevance per street (same order, 0..1; e.g. nearest = 1, farther < 1). */
  streetWeights?: number[];
  /** Grid bearing toward the driveway/curb cut, if one was identified. */
  towardDriveway?: number | null;
  /** A front-wall bearing a person marked on the map or plan (still only a frontage hint). */
  markedFront?: number | null;
};

export type FrontageCandidate = {
  bearing: number;
  lengthFt: number;
  /** 0..1 relative support from the evidence (not a probability). */
  support: number;
  reasons: string[];
};

export type FrontageResult = {
  status: "estimated" | "ambiguous" | "unknown";
  /** Present only when status = "estimated". */
  best: FrontageCandidate | null;
  candidates: FrontageCandidate[];
  /** ± degrees around `best.bearing` (wall spread + snapping + shape ambiguity). */
  uncertaintyDeg: number | null;
  flags: ("corner_lot" | "square_footprint" | "no_street_evidence" | "competing_facades" | "street_wall_mismatch")[];
};

const COS = (deg: number) => Math.cos((deg * Math.PI) / 180);

/**
 * Rank façades as frontage candidates. Deterministic scoring: alignment with each
 * piece of evidence (cosine, ignored beyond 60°) plus a small length term. Corner
 * lots, near-square footprints and close runners-up are reported as ambiguous
 * instead of being forced into one answer.
 */
export function frontageCandidates(fs: Facade[], ev: FrontageEvidence): FrontageResult {
  const flags: FrontageResult["flags"] = [];
  if (fs.length === 0) return { status: "unknown", best: null, candidates: [], uncertaintyDeg: null, flags };
  const streets = ev.towardStreets.filter(Number.isFinite);
  if (streets.length === 0 && ev.markedFront == null) flags.push("no_street_evidence");
  if (streets.length >= 2) {
    const apart = Math.max(...streets.flatMap((a) => streets.map((b) => circularDistance(a, b))));
    if (apart >= 60) flags.push("corner_lot");
  }
  const total = fs.reduce((s, f) => s + f.lengthFt, 0) || 1;
  const near = (a: number, b: number) => {
    const d = circularDistance(a, b);
    return d >= 60 ? 0 : COS(d);
  };
  const candidates = fs.map((f) => {
    const reasons: string[] = [];
    let score = 0;
    const streetHits = streets.map((s, i) => near(f.bearing, s) * (ev.streetWeights?.[i] ?? 1));
    const bestStreet = Math.max(0, ...streetHits);
    if (bestStreet > 0) {
      score += 1.0 * bestStreet;
      reasons.push("faces an adjacent street");
    }
    if (ev.towardDriveway != null && near(f.bearing, ev.towardDriveway) > 0) {
      score += 0.35 * near(f.bearing, ev.towardDriveway);
      reasons.push("faces the driveway side");
    }
    if (ev.markedFront != null && near(f.bearing, ev.markedFront) > 0) {
      score += 1.5 * near(f.bearing, ev.markedFront);
      reasons.push("matches the front wall marked by a person");
    }
    score += 0.2 * (f.lengthFt / total);
    return { bearing: f.bearing, lengthFt: f.lengthFt, support: score, reasons };
  });
  const max = Math.max(...candidates.map((c) => c.support)) || 1;
  candidates.forEach((c) => (c.support = Math.round((c.support / max) * 1000) / 1000));
  candidates.sort((a, b) => b.support - a.support || b.lengthFt - a.lengthFt);

  // shape: a near-square footprint gives little to choose between walls
  // compare the longest façade with the longest one roughly perpendicular to it
  // (opposite walls of a rectangle are equal, so "top two" would call every box square)
  const sorted = [...fs].sort((a, b) => b.lengthFt - a.lengthFt);
  const longest = sorted[0]!;
  const perp = sorted.find((f) => Math.abs(circularDistance(f.bearing, longest.bearing) - 90) <= 30);
  const elong = perp ? longest.lengthFt / Math.max(1, perp.lengthFt) : Infinity;
  if (elong < 1.08) flags.push("square_footprint");

  const top = candidates[0]!;
  const runner = candidates[1];
  if (runner && top.support - runner.support < 0.15 && circularDistance(top.bearing, runner.bearing) >= 45) flags.push("competing_facades");
  if (streets.length && ev.markedFront == null) {
    const bestStreetDelta = Math.min(...streets.map((s) => circularDistance(top.bearing, s)));
    if (bestStreetDelta > 30) flags.push("street_wall_mismatch");
  }

  const topFacade = fs.find((f) => f.bearing === top.bearing)!;
  const snap = streets.length ? Math.min(...streets.map((s) => circularDistance(top.bearing, s))) : 0;
  const uncertaintyDeg = Math.min(45, Math.round((4 + topFacade.spreadDeg + Math.min(snap, 30) * 0.25 + (flags.includes("square_footprint") ? 10 : 0)) * 10) / 10);

  const ambiguous = flags.includes("corner_lot") || flags.includes("competing_facades") || flags.includes("no_street_evidence") || top.reasons.length === 0;
  return {
    status: ambiguous ? (top.reasons.length === 0 ? "unknown" : "ambiguous") : "estimated",
    best: ambiguous ? null : top,
    candidates,
    uncertaintyDeg: ambiguous ? null : uncertaintyDeg,
    flags,
  };
}

/** Convenience: outward bearing a person drew as a vector in grid coordinates. */
export function markedFrontBearing(dx: number, dy: number): number | null {
  const b = gridBearing(dx, dy);
  return b == null ? null : normDeg(b);
}
