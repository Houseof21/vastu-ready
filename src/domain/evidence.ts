import type { Cardinal8, DataSource, VastuAttribute } from "./types";
import type { Property } from "./property";
import type { OrientationEstimate } from "./orientation";

/**
 * Evidence-aware property attributes.
 *
 * Every attribute a search can test is an `Evidence<T>`: a value OR unknown, plus
 * where it came from, how far it can be trusted, and when it was observed.
 * "Unknown means unknown" — a missing field is never coerced to 0/false.
 *
 * States:
 *  - confirmed   a person verified it (agent/buyer confirmation, studio check)
 *  - reported    stated by an authorized source (MLS structured field, provider,
 *                county record, user-entered fact, or clearly-labeled demo data)
 *  - estimated   derived (GIS geometry, AI/vision proposal, straight-line commute)
 *  - conflicting sources at the same trust tier disagree → needs verification
 *  - unknown     no usable evidence
 *
 * Only confirmed + reported evidence can SATISFY or FAIL a Required rule;
 * estimated/conflicting/unknown leave the property as a potential match.
 */

export type EvidenceState = "confirmed" | "reported" | "estimated" | "conflicting" | "unknown";

export type EvidenceSource =
  | "agent" // agent confirmation / override
  | "listing_agent" // answer from the listing agent (reported, not independently verified)
  | "builder" // builder-provided plan/lot data (reported)
  | "buyer" // buyer confirmation
  | "mls" // MLS structured field
  | "listing_text" // MLS remarks / agent-reported text
  | "floorplan" // permitted floor plan (manually read)
  | "provider" // licensed non-MLS data provider (e.g. RentCast)
  | "county" // county assessor / GIS record facts
  | "gis" // geometry-derived estimate
  | "ai_estimate" // vision / LLM proposal
  | "approximation" // e.g. straight-line commute
  | "user_entered" // manual entry, not verified
  | "demo" // fictional demo data (always labeled)
  | "unknown";

export type Evidence<T> = {
  value: T | null;
  state: EvidenceState;
  source: EvidenceSource;
  /** ms epoch of the observation/confirmation, when known. */
  observedAt: number | null;
  /** Only when calibrated; never shown as false precision. */
  confidence?: number;
  /** Disagreeing values from other sources (kept, never silently dropped). */
  conflicts?: { value: T; source: EvidenceSource }[];
  note?: string;
};

export const unknownEvidence = <T>(): Evidence<T> => ({
  value: null,
  state: "unknown",
  source: "unknown",
  observedAt: null,
});

export function ev<T>(
  value: T | null | undefined,
  state: Exclude<EvidenceState, "unknown" | "conflicting">,
  source: EvidenceSource,
  observedAt: number | null = null,
  extra?: Partial<Evidence<T>>,
): Evidence<T> {
  if (value == null) return unknownEvidence<T>();
  return { value, state, source, observedAt, ...extra };
}

/** Evidence that may satisfy/fail a Required rule. */
export function isAccepted(e: Evidence<unknown>): boolean {
  return e.value != null && (e.state === "confirmed" || e.state === "reported");
}

/** Trust tier per source (higher wins). Manual confirmation outranks everything. */
const RANK: Record<EvidenceSource, number> = {
  agent: 6,
  buyer: 6,
  mls: 5,
  listing_agent: 5,
  builder: 4,
  county: 4,
  floorplan: 4,
  provider: 4,
  user_entered: 3,
  listing_text: 3,
  demo: 3,
  gis: 2,
  ai_estimate: 1,
  approximation: 1,
  unknown: 0,
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Combine candidate observations for ONE attribute by source precedence.
 *  - The highest-tier evidence wins.
 *  - If two top-tier sources disagree → `conflicting` (route to verification).
 *  - Lower-tier disagreements are preserved in `conflicts`, never discarded.
 *  - Inference never overwrites confirmed/reported evidence.
 */
export function resolveEvidence<T>(candidates: Evidence<T>[]): Evidence<T> {
  const known = candidates.filter((c) => c.value != null && c.state !== "unknown");
  if (!known.length) return unknownEvidence<T>();
  const sorted = [...known].sort(
    (a, b) => RANK[b.source] - RANK[a.source] || (b.observedAt ?? 0) - (a.observedAt ?? 0),
  );
  const top = sorted[0];
  const topTier = sorted.filter((c) => RANK[c.source] === RANK[top.source]);
  const disagreeTop = topTier.filter((c) => !same(c.value, top.value));
  const conflicts = sorted
    .filter((c) => c !== top && !same(c.value, top.value))
    .map((c) => ({ value: c.value as T, source: c.source }));
  // A later manual confirmation at the same tier supersedes an earlier one
  // (it's the audit-tracked correction); different sources at the tier conflict.
  const realTopConflict = disagreeTop.some((c) => c.source !== top.source);
  if (realTopConflict) {
    return { ...top, state: "conflicting", conflicts };
  }
  return conflicts.length ? { ...top, conflicts } : top;
}

// ---- Property → evidence map --------------------------------------------------

export type PrimaryLevel = "main" | "upper" | "lower";
export type Level = PrimaryLevel;

/**
 * Optional structured layout/feature details. Absent = unknown. Populated from
 * MLS structured fields (e.g. RESO MainLevelBedrooms), permitted floor plans,
 * or agent/buyer confirmation — never inferred from total bed count or photos.
 */
export type PropertyDetails = {
  stories?: Evidence<number>;
  primaryLevel?: Evidence<PrimaryLevel>;
  bedroomsMain?: Evidence<number>;
  bedroomsUpper?: Evidence<number>;
  bedroomsLower?: Evidence<number>;
  fullBaths?: Evidence<number>;
  fullBathMain?: Evidence<boolean>;
  officeMain?: Evidence<boolean>;
  privatePool?: Evidence<boolean>;
  communityPool?: Evidence<boolean>;
  hoaMonthly?: Evidence<number>;
  stepFreeEntry?: Evidence<boolean>;
  basement?: Evidence<boolean>;
  garageSpaces?: Evidence<number>;
  facing?: Evidence<Cardinal8>;
};

export type EvidenceMap = {
  price: Evidence<number>;
  city: Evidence<string>;
  zip: Evidence<string>;
  area: Evidence<string>;
  beds: Evidence<number>;
  baths: Evidence<number>;
  fullBaths: Evidence<number>;
  sqft: Evidence<number>;
  lotAcres: Evidence<number>;
  yearBuilt: Evidence<number>;
  stories: Evidence<number>;
  primaryLevel: Evidence<PrimaryLevel>;
  bedroomsMain: Evidence<number>;
  bedroomsUpper: Evidence<number>;
  bedroomsLower: Evidence<number>;
  fullBathMain: Evidence<boolean>;
  officeMain: Evidence<boolean>;
  garageSpaces: Evidence<number>;
  privatePool: Evidence<boolean>;
  communityPool: Evidence<boolean>;
  hoaMonthly: Evidence<number>;
  stepFreeEntry: Evidence<boolean>;
  newConstruction: Evidence<boolean>;
  basement: Evidence<boolean>;
  driveMinutes: Evidence<number>;
  homeType: Evidence<string>;
  facing: Evidence<Cardinal8>;
  entrance: Evidence<Cardinal8>;
};

export type FieldKey = keyof EvidenceMap;

/** The reporting source + state for a property's base listing facts. */
function baseSource(p: Property): { source: EvidenceSource; state: "reported" } {
  switch (p.source) {
    case "mls":
      return { source: "mls", state: "reported" };
    case "rentcast":
      return { source: "provider", state: "reported" };
    case "gis":
      return { source: "county", state: "reported" };
    case "manual":
    case "url":
      return { source: "user_entered", state: "reported" };
    default:
      return { source: "demo", state: "reported" };
  }
}

/** Map a legacy Vastu attribute (value+confidence+source) to Evidence. */
export function fromVastuAttr<T>(a: VastuAttribute<T> | undefined): Evidence<T> {
  if (!a || a.value == null || a.source === "unknown") return unknownEvidence<T>();
  const map: Record<DataSource, { state: EvidenceState; source: EvidenceSource }> = {
    manual: { state: "confirmed", source: "agent" },
    mls: { state: "reported", source: "mls" },
    floorplan: { state: "reported", source: "floorplan" },
    demo: { state: "reported", source: "demo" },
    satellite: { state: "estimated", source: "gis" },
    inference: { state: "estimated", source: "ai_estimate" },
    unknown: { state: "unknown", source: "unknown" },
  };
  const m = map[a.source];
  return { value: a.value, state: m.state, source: m.source, observedAt: null, confidence: a.confidence };
}

/** Orientation-studio record → facing evidence (confirmed only when a person confirmed). */
export function fromOrientation(o: OrientationEstimate | undefined): Evidence<Cardinal8> {
  if (!o || !o.cardinal) return unknownEvidence<Cardinal8>();
  return {
    value: o.cardinal,
    state: o.confirmed ? "confirmed" : "estimated",
    source: o.confirmed ? "agent" : "gis",
    observedAt: null,
    note: o.uncertaintyDeg ? `±${Math.round(o.uncertaintyDeg)}°` : undefined,
  };
}

/**
 * Build the evidence map for a property. Zero/blank numeric facts from live
 * sources are UNKNOWN (feeds use 0 for "absent"), except for demo homes where the
 * fictional record is complete by construction.
 */
export function propertyEvidence(p: Property): EvidenceMap {
  const b = baseSource(p);
  const demo = p.source === "mock";
  const num = (v: number | null | undefined, allowZero = false): Evidence<number> =>
    v != null && Number.isFinite(v) && (v > 0 || (allowZero && demo)) ? ev(v, b.state, b.source) : unknownEvidence();
  const d = p.details ?? {};
  const orNull = <T>(e: Evidence<T> | undefined) => e ?? unknownEvidence<T>();

  // Facing: combine the listing's Vastu attribute, the studio record and any detail evidence.
  const facing = resolveEvidence<Cardinal8>([
    fromVastuAttr(p.vastu?.facingDirection),
    fromOrientation(p.orientation?.entranceFacing),
    fromOrientation(p.orientation?.frontageEstimate),
    orNull(d.facing),
  ]);

  const drive: Evidence<number> =
    p.driveMinutes == null
      ? unknownEvidence()
      : demo
        ? ev(p.driveMinutes, "reported", "demo")
        : ev(p.driveMinutes, "estimated", "approximation", null, { note: "Straight-line estimate, not a routed time" });

  // Garage spaces: base field if known (>0), otherwise detail evidence.
  const garage = d.garageSpaces ?? (p.garageSpaces > 0 || demo ? num(p.garageSpaces, true) : unknownEvidence<number>());

  // Pool: only demo/manual records carry a trustworthy pool flag on the base record;
  // live feeds default `pool:false` when absent, so treat as unknown there.
  const privatePool =
    d.privatePool ?? (demo || p.source === "manual" ? ev(p.pool, b.state, b.source) : unknownEvidence<boolean>());

  // Fictional homes never claim an MLS/agent source, even if their seed data says so.
  const demoize = <T,>(e: Evidence<T>): Evidence<T> =>
    demo && e.value != null && (e.state === "reported" || e.state === "confirmed") ? { ...e, state: "reported", source: "demo" } : e;

  return {
    price: num(p.price),
    city: p.address.city ? ev(p.address.city, b.state, b.source) : unknownEvidence(),
    zip: p.address.zip ? ev(p.address.zip, b.state, b.source) : unknownEvidence(),
    area: p.address.neighborhood ? ev(p.address.neighborhood, b.state, b.source) : unknownEvidence(),
    beds: num(p.beds),
    baths: num(p.baths),
    fullBaths: orNull(d.fullBaths),
    sqft: num(p.sqft),
    lotAcres: num(p.lotAcres),
    yearBuilt: num(p.yearBuilt),
    stories: orNull(d.stories),
    primaryLevel: orNull(d.primaryLevel),
    bedroomsMain: orNull(d.bedroomsMain),
    bedroomsUpper: orNull(d.bedroomsUpper),
    bedroomsLower: orNull(d.bedroomsLower),
    fullBathMain: orNull(d.fullBathMain),
    officeMain: orNull(d.officeMain),
    garageSpaces: garage,
    privatePool,
    communityPool: orNull(d.communityPool),
    hoaMonthly: orNull(d.hoaMonthly),
    stepFreeEntry: orNull(d.stepFreeEntry),
    newConstruction: demo || p.source === "mls" ? ev(p.newConstruction, b.state, b.source) : unknownEvidence(),
    basement: orNull(d.basement),
    driveMinutes: drive,
    homeType: ev(p.homeType, b.state, b.source),
    facing: demoize(facing),
    entrance: demoize(fromVastuAttr(p.vastu?.entranceDirection)),
  };
}

/**
 * Overlay a listing's latest OBSERVED facts (price) onto property evidence, so
 * matching uses the current list price after a price change rather than a stale
 * catalog copy.
 */
export function withListingFacts(
  ev: EvidenceMap,
  listing: { price: number | null; demo: boolean; lastObservedAt: number },
): EvidenceMap {
  if (listing.price == null || !(listing.price > 0)) return ev;
  return { ...ev, price: { value: listing.price, state: "reported", source: listing.demo ? "demo" : "mls", observedAt: listing.lastObservedAt } };
}
