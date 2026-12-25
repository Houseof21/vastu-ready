import type { Cardinal8, LotShape, Quality, RoadPosition, PropertyVastu, VastuAttribute } from "@/domain/types";
import type { StoredOrientation, NeedsConfirmationReason, OrientationEstimate } from "@/domain/orientation";
import { assessFrontage, type FrontageAssessment } from "./frontage";
import { addressStreet, parcelMatchesAddress, sameStreetAddress, zipOf } from "./address-identity";
import { NC_STATE_PLANE, gridConvergence, sectorOf } from "@/domain/geo/bearing";
import {
  bearingToCardinal8,
  emptyEstimate,
} from "@/domain/orientation";
import {
  ringCentroid,
  nearestOnPaths,
  pathHeadingNear,
  frontageFromStreet,
  openSpaceByDirection,
  openSpaceQuality,
  classifyLotShape,
  ringAreaSqFt,
} from "./geometry";
import {
  geocode,
  parcelAtPoint,
  parcelBySiteAddress,
  footprintForParcel,
  streetsNearParcel,
  aerialUrlForRing,
  footprintNearPoint,
  project4326to3857,
  WEB_MERCATOR_SR,
  type GeocodeResult,
} from "./arcgis";

/**
 * Layer 1 of the orientation system: derive a home's EXTERIOR orientation from
 * county GIS — building footprint + parcel + street centerlines — with honest
 * confidence. This never fabricates the interior: entrance-facing is an estimate
 * (the street-facing façade) that a person confirms in the Orientation Studio,
 * and room zones are left unknown because no GIS layer carries them.
 */

export type GisDerived = {
  facing: Cardinal8;
  facingBearingDeg: number;
  frontage: Cardinal8;
  streetName: string | null;
  streetHeadingDeg: number | null;
  lotShape: LotShape;
  roadPosition: RoadPosition;
  openSpace: Record<Cardinal8, number>;
  openSpaceNE: Quality;
  snapDeg: number;
  elongation: number;
  streetDistanceFt: number;
  footprintAreaSqFt: number;
};

export type GisOrientationResult = {
  ok: boolean;
  stage: "geocode" | "parcel" | "footprint" | "complete";
  message: string;
  matchedAddress?: string;
  coords?: { lng: number; lat: number };
  parcel?: {
    siteAddress: string | null;
    city: string | null;
    zip: string | null;
    deedAcres: number | null;
    yearBuilt: number | null;
    heatedAreaSqft: number | null;
    assessedValue: number | null;
    typeUse: string | null;
  };
  derived?: GisDerived;
  orientation?: StoredOrientation;
  vastuExterior?: Pick<PropertyVastu, "facingDirection" | "lotShape" | "roadPosition" | "openSpaceNE">;
  aerialUrl?: string;
  /** Which data tier produced this: full county (Wake) or national footprint-only. */
  coverage?: "wake" | "national";
};

const sat = <T>(value: T | null, confidence: number): VastuAttribute<T> => ({
  value,
  confidence,
  source: "satellite",
});
const inferred = <T>(value: T | null, confidence: number): VastuAttribute<T> => ({
  value,
  confidence,
  source: "inference",
});

/** Frontage → stored estimate + needs-confirmation flags. Never sets the entrance. */
function frontageRecord(a: FrontageAssessment): {
  estimate: OrientationEstimate;
  cardinal: Cardinal8 | null;
  candidates: NonNullable<StoredOrientation["frontageCandidates"]>;
  needs: NeedsConfirmationReason[];
} {
  const needs: NeedsConfirmationReason[] = ["no_entrance"]; // the door is never inferred from the street
  if (a.flags.includes("corner_lot")) needs.push("corner_lot");
  if (a.flags.includes("competing_facades")) needs.push("competing_frontage");
  if (a.flags.includes("street_wall_mismatch")) needs.push("footprint_unaligned");
  if (a.sector.status === "ambiguous") needs.push("near_sector_boundary");
  const cardinal = a.trueBearing != null ? (sectorOf(a.trueBearing) as Cardinal8) : null;
  return {
    estimate: {
      ...emptyEstimate(),
      bearingDeg: a.trueBearing,
      cardinal,
      northType: a.trueBearing != null ? "true" : "unknown",
      uncertaintyDeg: a.uncertaintyDeg ?? 0,
      confirmed: false,
      source: a.trueBearing != null ? "gis" : "unknown",
    },
    cardinal,
    candidates: a.candidates.slice(0, 4).map((c) => ({
      bearingDeg: Math.round(c.bearing * 10) / 10,
      cardinal: sectorOf(c.bearing) as Cardinal8,
      support: c.support,
      reasons: c.reasons,
    })),
    needs,
  };
}

export async function deriveOrientationFromAddress(address: string): Promise<GisOrientationResult> {
  if (!addressStreet(address)) return { ok: false, stage: "geocode", message: "Enter a complete street number, street name and suffix, city, state and ZIP. Unit-level addresses require manual verification." };
  let geo = await geocode(address);
  let parcel = geo ? await parcelAtPoint(geo.lng, geo.lat) : null;
  // Census street interpolation may land on a different house (even inside its parcel).
  // Resolve the requested site address directly in Wake before using any geometry.
  if ((!parcel || !parcelMatchesAddress(address, parcel)) && /\bNC\b/i.test(address) && zipOf(address)) {
    const exact = await parcelBySiteAddress(address);
    if (exact) { parcel = exact.parcel; geo = exact.geo; }
  }
  if (parcel && !parcelMatchesAddress(address, parcel)) {
    return { ok: false, stage: "parcel", message: "The public map located a different property. No orientation report was created. Verify the address or enter details manually." };
  }
  if (!geo || !sameStreetAddress(address, geo.matchedAddress) || (zipOf(address) && zipOf(geo.matchedAddress) !== zipOf(address) && !parcel)) {
    return { ok: false, stage: "geocode", message: "The exact requested address could not be verified. No orientation report was created." };
  }
  if (!parcel || parcel.ring.length < 3) {
    // Outside the full-fidelity county coverage — fall back to the national
    // footprint-only path (facing from the building footprint + geocode point).
    return deriveNationalOrientation(geo);
  }
  // Footprint and streets both depend only on the parcel — fetch in parallel.
  const [footprint, streets] = await Promise.all([
    footprintForParcel(parcel.ring),
    streetsNearParcel(parcel.ring),
  ]);

  const parcelOut = {
    siteAddress: parcel.siteAddress,
    city: parcel.city,
    zip: parcel.zip,
    deedAcres: parcel.deedAcres,
    yearBuilt: parcel.yearBuilt,
    heatedAreaSqft: parcel.heatedAreaSqft,
    assessedValue: parcel.assessedValue,
    typeUse: parcel.typeUse,
  };

  if (!footprint || footprint.ring.length < 3) {
    return {
      ok: false,
      stage: "footprint",
      message:
        "Found the parcel but no building footprint on it (vacant lot, or the footprint isn't published). Lot facts are available; orientation needs a footprint.",
      matchedAddress: geo.matchedAddress,
      coords: { lng: geo.lng, lat: geo.lat },
      parcel: parcelOut,
      aerialUrl: aerialUrlForRing(parcel.ring),
    };
  }

  // --- Geometry -------------------------------------------------------------
  const allPaths = streets.flatMap((s) => s.paths);
  const centroid = ringCentroid(footprint.ring);
  const near = allPaths.length ? nearestOnPaths(centroid, allPaths) : null;

  // Frontage from the building's own walls vs EACH nearby street (corner lots show
  // up as two credible fronts). Fallback hint: the parcel centroid (lots open to
  // the street). Bearings converted from NC State Plane grid north to true north.
  const streetDistanceFt = near ? Math.round(near.distance) : Infinity;
  const fa = assessFrontage({
    footprint: footprint.ring,
    streets,
    fallbackToward: { point: ringCentroid(parcel.ring), kind: "parcel_centroid" },
    convergenceDeg: gridConvergence(NC_STATE_PLANE, geo.lng),
  });
  const fr = frontageRecord(fa);
  const frontage = frontageFromStreet(footprint.ring, fa.candidates[0] ? fa.candidates[0].bearing : 0); // diagnostics only
  const streetHeadingDeg = allPaths.length ? pathHeadingNear(centroid, allPaths) : null;
  const streetName = nearestStreetName(centroid, streets);
  const setbacks = openSpaceByDirection(parcel.ring, footprint.ring);
  const openNE = openSpaceQuality(setbacks, "NE");
  const lotShape = classifyLotShape(parcel.ring);
  const roadPosition = inferRoadPosition(streets);

  const topCard = (fa.candidates[0] ? sectorOf(fa.candidates[0].bearing) : frontage.cardinal) as Cardinal8;
  const derived: GisDerived = {
    facing: fr.cardinal ?? topCard,
    facingBearingDeg: Math.round(fa.trueBearing ?? fa.candidates[0]?.bearing ?? frontage.bearingDeg),
    frontage: fr.cardinal ?? topCard,
    streetName,
    streetHeadingDeg: streetHeadingDeg != null ? Math.round(streetHeadingDeg) : null,
    lotShape,
    roadPosition,
    openSpace: roundRecord(setbacks),
    openSpaceNE: openNE,
    snapDeg: Math.round(frontage.snapDeg),
    elongation: Math.round(frontage.elongation * 100) / 100,
    streetDistanceFt: Number.isFinite(streetDistanceFt) ? streetDistanceFt : -1,
    footprintAreaSqFt: Math.round(ringAreaSqFt(footprint.ring)),
  };

  // --- Honest confidence + flags -------------------------------------------
  const needs = fr.needs;
  if (fa.evidenceKind !== "street_centerlines") needs.push("footprint_unaligned");

  const orientation: StoredOrientation = {
    entranceFacing: emptyEstimate(), // the door's direction needs door evidence or a person
    frontageEstimate: fr.estimate,
    frontageCandidates: fr.candidates,
    entranceLocationZone: null, // which zone the door sits in needs a floor plan
    buildingFrontage: fr.cardinal,
    streetDirection: streetHeadingDeg != null ? bearingToCardinal8(streetHeadingDeg) : null,
    northType: "true",
    planNorthDeg: 0,
    needsConfirmation: Array.from(new Set(needs)),
    evidence: [
      {
        id: "gis-footprint",
        kind: "property_map",
        name: "County building footprint + parcel (Wake GIS)",
        dataUrl: aerialUrlForRing(parcel.ring),
        footprint: "actual",
        note: `Street-facing façade derived from footprint vs. ${streetName ?? "nearest street"}.`,
      },
    ],
    activity: [
      {
        at: Date.now(),
        by: "system",
        action: "Derived exterior orientation from county GIS (footprint + parcel + street)",
      },
    ],
  };

  const vastuExterior = {
    // building facing = frontage; null when the front is ambiguous (corner lot, competing sides)
    facingDirection: sat<Cardinal8>(fr.cardinal, fr.cardinal ? 0.62 : 0),
    lotShape: sat<LotShape>(lotShape, 0.7),
    roadPosition: inferred<RoadPosition>(roadPosition, 0.55),
    openSpaceNE: sat<Quality>(openNE, 0.5),
  };

  return {
    ok: true,
    stage: "complete",
    message:
      (fr.cardinal
        ? "Building frontage estimated from county GIS. The main door's direction isn't known yet — confirm it per home."
        : "More than one side of this building could be the front (for example a corner lot). Pick the front and mark the door to confirm.") +
      (parcel.approxMatch
        ? " (The geocode landed just off the lot, so we snapped to the nearest parcel — verify it's the right home.)"
        : ""),
    matchedAddress: geo.matchedAddress,
    coords: { lng: geo.lng, lat: geo.lat },
    parcel: parcelOut,
    derived,
    orientation,
    vastuExterior,
    aerialUrl: aerialUrlForRing(parcel.ring),
    coverage: "wake",
  };
}

/**
 * National fallback: derive facing from the FEMA/USA-Structures footprint and the
 * street-interpolated geocode point (no parcels or county streets). Lower
 * fidelity — lot shape, road position, and open-space stay unknown, and the
 * uncertainty is wider — but it works anywhere in the US. Still an estimate to
 * confirm; nothing is fabricated.
 */
async function deriveNationalOrientation(geo: GeocodeResult): Promise<GisOrientationResult> {
  const fp = await footprintNearPoint(geo.lng, geo.lat);
  if (!fp || fp.ring.length < 3) {
    return {
      ok: false,
      stage: "footprint",
      message:
        "No building footprint found near that address in the national dataset. Try a more specific address, or add county coverage for this area.",
      matchedAddress: geo.matchedAddress,
      coords: { lng: geo.lng, lat: geo.lat },
    };
  }
  // Web Mercator is conformal with vertical meridians: grid north = true north (γ = 0).
  // No road data here, so the geocoded street point is a weak frontage hint.
  const pt = project4326to3857(geo.lng, geo.lat);
  const fa = assessFrontage({
    footprint: fp.ring,
    streets: [],
    fallbackToward: { point: pt, kind: "geocode_point" },
    convergenceDeg: 0,
    extraUncertaintyDeg: 6,
  });
  const fr = frontageRecord(fa);
  const needs = fr.needs;
  const frontage = frontageFromStreet(fp.ring, fa.candidates[0] ? fa.candidates[0].bearing : 0); // diagnostics only

  const sqft = Math.round(fp.areaSqM * 10.7639);
  const orientation: StoredOrientation = {
    entranceFacing: emptyEstimate(),
    frontageEstimate: fr.estimate,
    frontageCandidates: fr.candidates,
    entranceLocationZone: null,
    buildingFrontage: fr.cardinal,
    streetDirection: null,
    northType: "true",
    planNorthDeg: 0,
    needsConfirmation: Array.from(new Set(needs)),
    evidence: [
      {
        id: "gis-footprint",
        kind: "property_map",
        name: "National building footprint (USA Structures)",
        dataUrl: aerialUrlForRing(fp.ring, 560, WEB_MERCATOR_SR),
        footprint: "actual",
        note: "Street-facing façade derived from the footprint vs. the geocoded street location.",
      },
    ],
    activity: [
      { at: Date.now(), by: "system", action: "Derived facing from the national building footprint (no parcel/streets)" },
    ],
  };

  const topCard = (fa.candidates[0] ? sectorOf(fa.candidates[0].bearing) : frontage.cardinal) as Cardinal8;
  const derived: GisDerived = {
    facing: fr.cardinal ?? topCard,
    facingBearingDeg: Math.round(fa.trueBearing ?? fa.candidates[0]?.bearing ?? frontage.bearingDeg),
    frontage: fr.cardinal ?? topCard,
    streetName: null,
    streetHeadingDeg: null,
    lotShape: "regular", // unknown at this tier; placeholder not scored (vastuExterior omits it)
    roadPosition: "mid_block",
    openSpace: {} as Record<Cardinal8, number>,
    openSpaceNE: "moderate",
    snapDeg: Math.round(frontage.snapDeg),
    elongation: Math.round(frontage.elongation * 100) / 100,
    streetDistanceFt: -1,
    footprintAreaSqFt: sqft,
  };

  return {
    ok: true,
    stage: "complete",
    message:
      "Building frontage estimated from the national building footprint (lower fidelity — lot, road and open space aren't available outside full county coverage). The main door's direction isn't known yet — confirm it per home.",
    matchedAddress: geo.matchedAddress,
    coords: { lng: geo.lng, lat: geo.lat },
    // Only facing is known at the national tier; everything else stays unknown.
    vastuExterior: {
      facingDirection: sat<Cardinal8>(fr.cardinal, fr.cardinal ? 0.5 : 0),
      lotShape: { value: null, confidence: 0, source: "unknown" },
      roadPosition: { value: null, confidence: 0, source: "unknown" },
      openSpaceNE: { value: null, confidence: 0, source: "unknown" },
    },
    orientation,
    derived,
    aerialUrl: aerialUrlForRing(fp.ring, 560, WEB_MERCATOR_SR),
    coverage: "national",
  };
}

function roundRecord(r: Record<Cardinal8, number>): Record<Cardinal8, number> {
  const out = {} as Record<Cardinal8, number>;
  (Object.keys(r) as Cardinal8[]).forEach((k) => (out[k] = Math.round(r[k])));
  return out;
}

function nearestStreetName(centroid: [number, number], streets: { name: string | null; paths: [number, number][][] }[]): string | null {
  let best: { name: string | null; dist: number } | null = null;
  for (const s of streets) {
    const n = nearestOnPaths(centroid, s.paths);
    if (n && (!best || n.distance < best.dist)) best = { name: s.name, dist: n.distance };
  }
  return best?.name ?? null;
}

function inferRoadPosition(streets: { name: string | null }[]): RoadPosition {
  const names = new Set(streets.map((s) => (s.name ?? "").trim().toUpperCase()).filter(Boolean));
  if (names.size >= 2) return "corner";
  return "mid_block";
}
