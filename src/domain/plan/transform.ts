/**
 * Floor-plan ↔ true-north alignment (pure, deterministic, tested).
 *
 * Plan images use IMAGE coordinates: u to the right, v DOWN. The world frame is a
 * local true-north frame: x = east, y = north (feet when the scale is known,
 * otherwise arbitrary units). A transform is a similarity, optionally with a
 * mirror (plans are often drawn flipped relative to the built home):
 *
 *   world = s · R(θ) · M · [u, −v] + t        M = diag(−1, 1) when mirrored
 *
 * Nothing here assumes screen-up is north. A plan with no legible north arrow and
 * no matched landmarks has NO transform, and layout facts from it can still be
 * used — but nothing that needs a direction (Vastu zones, door bearing) can be.
 */
import { circularDistance, gridBearing, normDeg } from "@/domain/geo/bearing";

export type ImgPt = [number, number]; // [u, v], v down
export type WorldPt = [number, number]; // [east, north]

export type PlanTransform = {
  /** Bearing that plan-UP points to after any mirroring (0 = up is north). */
  upBearing: number;
  mirrored: boolean;
  /** World units per image pixel; null when no real measurement fixed the scale. */
  scale: number | null;
  /** World position of image origin (only meaningful with a scale). */
  translate: WorldPt;
  method: "north_arrow" | "control_points" | "manual_rotation";
  /** RMS misfit of the control points (world units), when measurable (≥3 points). */
  residual: number | null;
  /** ± degrees of rotational uncertainty implied by the method/residual. */
  rotationUncertaintyDeg: number;
  status: "aligned" | "uncertain";
  flags: ("handedness_unverified" | "high_residual" | "two_points_only" | "no_scale" | "mirror_detected")[];
};

const R = Math.PI / 180;

/** Apply the linear part (rotation, mirror, scale) to an image-space vector. */
export function applyLinear(t: Pick<PlanTransform, "upBearing" | "mirrored">, du: number, dv: number, scale = 1): WorldPt {
  // image → "y-up" plan frame, then mirror, then rotate so plan-up points to upBearing
  let x = du;
  const y = -dv;
  if (t.mirrored) x = -x;
  // rotate clockwise by upBearing: a vector pointing plan-up (0,1) ends at bearing upBearing
  const c = Math.cos(t.upBearing * R);
  const s = Math.sin(t.upBearing * R);
  return [scale * (x * c + y * s), scale * (-x * s + y * c)];
}

export function applyTransform(t: PlanTransform, p: ImgPt): WorldPt {
  const [x, y] = applyLinear(t, p[0], p[1], t.scale ?? 1);
  return [x + t.translate[0], y + t.translate[1]];
}

/** True-north bearing of a direction drawn on the plan (e.g. the door's outward arrow). */
export function bearingOfPlanVector(t: PlanTransform | null, du: number, dv: number): number | null {
  if (!t) return null;
  const [x, y] = applyLinear(t, du, dv);
  return gridBearing(x, y);
}

/**
 * Transform from a legible north arrow drawn on the plan (its direction in image
 * coordinates). Mirroring can't be detected from an arrow alone, so it's taken as
 * given and flagged unless a person confirmed handedness.
 */
export function fromNorthArrow(arrow: { du: number; dv: number }, opts: { mirrored?: boolean; handednessConfirmed?: boolean } = {}): PlanTransform | null {
  if (arrow.du === 0 && arrow.dv === 0) return null;
  const mirrored = opts.mirrored ?? false;
  // the arrow must map to world north (bearing 0): find upBearing such that bearing(arrow) = 0
  const probe = bearingOfPlanVector({ upBearing: 0, mirrored, scale: null, translate: [0, 0], method: "north_arrow", residual: null, rotationUncertaintyDeg: 0, status: "aligned", flags: [] }, arrow.du, arrow.dv)!;
  const upBearing = normDeg(-probe);
  return {
    upBearing,
    mirrored,
    scale: null,
    translate: [0, 0],
    method: "north_arrow",
    residual: null,
    rotationUncertaintyDeg: 3, // a drawn arrow is rarely better than a few degrees
    status: opts.handednessConfirmed ? "aligned" : "uncertain",
    flags: ["no_scale", ...(opts.handednessConfirmed ? [] : (["handedness_unverified"] as const))],
  };
}

/** A person rotated the plan by eye on the map ("up points to X°"). */
export function fromManualRotation(upBearing: number, opts: { mirrored?: boolean; uncertaintyDeg?: number } = {}): PlanTransform {
  return {
    upBearing: normDeg(upBearing),
    mirrored: opts.mirrored ?? false,
    scale: null,
    translate: [0, 0],
    method: "manual_rotation",
    residual: null,
    rotationUncertaintyDeg: opts.uncertaintyDeg ?? 5,
    status: "uncertain",
    flags: ["no_scale"],
  };
}

type Fit = { upBearing: number; scale: number; translate: WorldPt; residual: number };

function fitSimilarity(pairs: { img: ImgPt; world: WorldPt }[], mirrored: boolean): Fit {
  // plan frame points (y up, mirror applied)
  const P = pairs.map(({ img }) => [mirrored ? -img[0] : img[0], -img[1]] as [number, number]);
  const Q = pairs.map(({ world }) => world);
  const n = P.length;
  const pc = P.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]);
  const qc = Q.reduce((a, q) => [a[0] + q[0] / n, a[1] + q[1] / n], [0, 0]);
  let sxx = 0;
  let sxy = 0;
  let pp = 0;
  for (let i = 0; i < n; i++) {
    const px = P[i]![0] - pc[0];
    const py = P[i]![1] - pc[1];
    const qx = Q[i]![0] - qc[0];
    const qy = Q[i]![1] - qc[1];
    sxx += px * qx + py * qy; // dot
    sxy += px * qy - py * qx; // cross
    pp += px * px + py * py;
  }
  const phi = Math.atan2(sxy, sxx); // counter-clockwise rotation, math frame
  const scale = pp > 0 ? Math.hypot(sxx, sxy) / pp : 1;
  const upBearing = normDeg(-phi / R); // clockwise compass rotation
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  const translate: WorldPt = [qc[0] - scale * (c * pc[0] - s * pc[1]), qc[1] - scale * (s * pc[0] + c * pc[1])];
  let err = 0;
  for (let i = 0; i < n; i++) {
    const x = scale * (c * P[i]![0] - s * P[i]![1]) + translate[0];
    const y = scale * (s * P[i]![0] + c * P[i]![1]) + translate[1];
    err += (x - Q[i]![0]) ** 2 + (y - Q[i]![1]) ** 2;
  }
  return { upBearing, scale, translate, residual: Math.sqrt(err / n) };
}

/**
 * Align from matched landmarks (plan corner ↔ footprint corner, door ↔ door on
 * the aerial, survey pins …). Two points fix rotation and scale but can't check
 * the fit or detect a mirror; three or more do both.
 *
 * `scaleIsMeasured`: true only when world coordinates are real measurements
 * (e.g. footprint in feet) — otherwise the scale is unitless and we keep it null.
 */
export function fromControlPoints(
  pairs: { img: ImgPt; world: WorldPt }[],
  opts: { scaleIsMeasured?: boolean; maxResidualFraction?: number } = {},
): PlanTransform | null {
  const clean = pairs.filter((p) => p.img.every(Number.isFinite) && p.world.every(Number.isFinite));
  if (clean.length < 2) return null;
  const span = Math.max(
    ...clean.flatMap((a) => clean.map((b) => Math.hypot(a.world[0] - b.world[0], a.world[1] - b.world[1]))),
  );
  if (span <= 0) return null;
  const normal = fitSimilarity(clean, false);
  const flags: PlanTransform["flags"] = [];
  let fit = normal;
  let mirrored = false;
  if (clean.length >= 3) {
    const flipped = fitSimilarity(clean, true);
    if (flipped.residual < normal.residual * 0.5) {
      fit = flipped;
      mirrored = true;
      flags.push("mirror_detected");
    }
  } else {
    flags.push("two_points_only", "handedness_unverified");
  }
  const residual = clean.length >= 3 ? fit.residual : null;
  const tol = (opts.maxResidualFraction ?? 0.02) * span;
  if (residual != null && residual > tol) flags.push("high_residual");
  if (!opts.scaleIsMeasured) flags.push("no_scale");
  // rotational uncertainty ≈ angle subtended by the misfit across the control span
  const rot = residual != null ? Math.max(1, (Math.atan2(residual, span) / R) * 2) : 4;
  return {
    upBearing: fit.upBearing,
    mirrored,
    scale: opts.scaleIsMeasured ? fit.scale : null,
    translate: opts.scaleIsMeasured ? fit.translate : [0, 0],
    method: "control_points",
    residual,
    rotationUncertaintyDeg: Math.round(rot * 10) / 10,
    status: residual != null && !flags.includes("high_residual") ? "aligned" : "uncertain",
    flags,
  };
}

/** Two transforms disagree beyond their stated uncertainty (e.g. north arrow vs landmarks). */
export function transformsConflict(a: PlanTransform, b: PlanTransform): boolean {
  if (a.mirrored !== b.mirrored) return true;
  return circularDistance(a.upBearing, b.upBearing) > a.rotationUncertaintyDeg + b.rotationUncertaintyDeg;
}

/** Small stable hash (djb2) for derived-result invalidation keys. */
export function stableHash(value: unknown): string {
  const s = JSON.stringify(value);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * Key for anything derived from a plan (room zones, door bearing, Vastu results).
 * When the transform, the room geometry or the rule-pack version changes, the key
 * changes and stored derived results must be recomputed.
 */
export function derivedKey(t: PlanTransform | null, geometry: unknown, rulePackVersion: string): string {
  const tk = t ? [Math.round(t.upBearing * 100) / 100, t.mirrored, t.scale && Math.round(t.scale * 1e6) / 1e6, t.method] : "none";
  return `${stableHash(tk)}.${stableHash(geometry)}.${rulePackVersion}`;
}
