import type { Cardinal8, RoadPosition } from "./types";
import { CARDINALS } from "./types";
import type { Evidence } from "./evidence";
import type { NeedsConfirmationReason } from "./orientation";

/**
 * Automated ESTIMATED facing pipeline — pure decisions (tested).
 *
 * The GIS step proposes a frontage bearing from footprint + parcel + streets. This
 * layer turns that proposal into honest evidence:
 *  - never `confirmed` (only a person confirms, in the Orientation Studio);
 *  - ambiguous geometry (corner lot, near a sector boundary, unaligned/square
 *    footprint, no road found, wide uncertainty) → UNKNOWN with candidate directions;
 *  - otherwise → ESTIMATED with ± uncertainty kept in the note.
 * Road direction alone is never treated as proof of facing.
 */

export type GisFacingInput = {
  bearingDeg: number | null;
  cardinal: Cardinal8 | null;
  uncertaintyDeg: number;
  roadPosition: RoadPosition | null;
  needsConfirmation: NeedsConfirmationReason[];
  /** Footprint long/short axis ratio (≈1 = square → frontage ambiguous). */
  elongation: number | null;
  coverage: "wake" | "national";
  observedAt: number;
};

export type FacingDecision = {
  evidence: Evidence<Cardinal8>;
  candidates: Cardinal8[];
  ambiguous: boolean;
  reasons: string[];
};

const MAX_UNCERTAINTY = 30;

/** Sectors within ±uncertainty of a bearing (8-sector compass, 45° each). */
export function sectorsWithin(bearing: number, uncertainty: number): Cardinal8[] {
  const out = new Set<Cardinal8>();
  for (let d = -uncertainty; d <= uncertainty; d += 5) {
    const b = (((bearing + d) % 360) + 360) % 360;
    out.add(CARDINALS[Math.round(b / 45) % 8]);
  }
  return CARDINALS.filter((c) => out.has(c));
}

export function decideFacing(i: GisFacingInput): FacingDecision {
  if (i.bearingDeg == null || i.cardinal == null) {
    return {
      evidence: { value: null, state: "unknown", source: "unknown", observedAt: i.observedAt },
      candidates: [],
      ambiguous: true,
      reasons: ["No building footprint or frontage could be derived."],
    };
  }
  const reasons: string[] = [];
  if (i.roadPosition === "corner") reasons.push("Corner lot — the front could face either street.");
  if (i.needsConfirmation.includes("near_sector_boundary")) reasons.push("Bearing sits near a compass-sector boundary.");
  if (i.needsConfirmation.includes("footprint_unaligned")) reasons.push("Footprint isn't aligned with the street.");
  if (i.elongation != null && i.elongation < 1.08) reasons.push("Footprint is nearly square, so the front side is unclear.");
  if (i.uncertaintyDeg > MAX_UNCERTAINTY) reasons.push(`Uncertainty is wide (±${Math.round(i.uncertaintyDeg)}°).`);

  const candidates = sectorsWithin(i.bearingDeg, Math.min(i.uncertaintyDeg, 60));
  if (i.roadPosition === "corner") {
    // Both street sides are plausible: add the perpendicular sectors.
    for (const turn of [90, 270]) {
      const c = CARDINALS[Math.round((((i.bearingDeg + turn) % 360) / 45)) % 8];
      if (!candidates.includes(c)) candidates.push(c);
    }
  }
  const note = `GIS ${i.coverage === "wake" ? "county" : "national footprint"} estimate, ±${Math.round(i.uncertaintyDeg)}°`;
  if (reasons.length) {
    return {
      evidence: { value: null, state: "unknown", source: "gis", observedAt: i.observedAt, note: `Ambiguous — possible: ${candidates.join(", ")}. ${note}` },
      candidates,
      ambiguous: true,
      reasons,
    };
  }
  return {
    evidence: { value: i.cardinal, state: "estimated", source: "gis", observedAt: i.observedAt, note },
    candidates,
    ambiguous: false,
    reasons: [],
  };
}

export type FacingJob = {
  listingKey: string;
  address: string;
  /** Existing facing evidence state for the listing. */
  facingState: Evidence<unknown>["state"];
  /** Active client profiles that need facing for this listing. */
  demand: number;
  listedAt: number | null;
  lastAttemptAt: number | null;
};

const RETRY_MS = 7 * 86_400_000;

/**
 * Which listings to analyze next: skip anything already confirmed/reported, skip
 * recent attempts (cache + back-off), then highest client demand first, newest next.
 */
export function prioritizeFacingJobs(jobs: FacingJob[], now: number, limit: number): FacingJob[] {
  return jobs
    .filter((j) => j.facingState !== "confirmed" && j.facingState !== "reported")
    .filter((j) => j.lastAttemptAt == null || now - j.lastAttemptAt >= RETRY_MS)
    .filter((j) => j.address && !/unavailable/i.test(j.address))
    .sort((a, b) => b.demand - a.demand || (b.listedAt ?? 0) - (a.listedAt ?? 0) || a.listingKey.localeCompare(b.listingKey))
    .slice(0, limit);
}
