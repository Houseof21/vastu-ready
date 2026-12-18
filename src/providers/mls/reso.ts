import type { HotSheetEvent, HotSheetListing, HotSheetChangeType } from "@/domain/hotsheet";
import { listingKey } from "@/domain/hotsheet";
import type { ListingFacts } from "@/domain/listing";
import type { Property, HomeType } from "@/domain/property";
import type { PropertyVastu, VastuAttribute } from "@/domain/types";

/**
 * RESO Web API (Data Dictionary) Property record → hot-sheet listing/event.
 *
 * Uses standard RESO field names so this works against any RESO-certified feed
 * (Trestle, Bridge, …). Agent-only fields (PrivateRemarks, ShowingInstructions)
 * are carried through on the listing and stripped for client views downstream.
 * Pure and deterministic — unit-tested without a live feed.
 */

export type ResoProperty = {
  ListingKey?: string;
  ListingId?: string;
  UnparsedAddress?: string;
  StreetNumber?: string;
  StreetDirPrefix?: string;
  StreetName?: string;
  StreetSuffix?: string;
  City?: string;
  StateOrProvince?: string;
  PostalCode?: string;
  ListPrice?: number;
  BedroomsTotal?: number;
  BathroomsTotalInteger?: number;
  LivingArea?: number;
  LotSizeAcres?: number;
  YearBuilt?: number;
  StandardStatus?: string;
  PublicRemarks?: string;
  PrivateRemarks?: string;
  ShowingInstructions?: string;
  ModificationTimestamp?: string;
  Latitude?: number;
  Longitude?: number;
  PropertyType?: string;
  PropertySubType?: string;
  CountyOrParish?: string;
  SubdivisionName?: string;
  NewConstructionYN?: boolean;
  PoolPrivateYN?: boolean;
  GarageSpaces?: number;
  ArchitecturalStyle?: string[] | string;
  // Chronology (RESO standard names; per-MLS population varies — absent = unknown)
  OnMarketTimestamp?: string;
  OnMarketDate?: string;
  ListingContractDate?: string;
  PriceChangeTimestamp?: string;
  StatusChangeTimestamp?: string;
  // Layout / features
  MainLevelBedrooms?: number;
  StoriesTotal?: number;
  PoolCommunityYN?: boolean;
  AssociationFee?: number;
  AssociationFeeFrequency?: string;
  DirectionFaces?: string;
  /** Present when the query used $expand=Media. */
  Media?: ResoMedia[];
};

/**
 * RESO Media resource record. Floor plans are carried as Media with
 * MediaCategory "Floor Plan" (RESO Data Dictionary enum); photos as "Photo".
 */
export type ResoMedia = {
  MediaKey?: string;
  MediaURL?: string;
  MediaCategory?: string;
  Order?: number;
  ShortDescription?: string;
  MimeType?: string;
  /** Some feeds flag the preferred/hero image. */
  PreferredPhotoYN?: boolean;
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function isFloorPlan(m: ResoMedia): boolean {
  const cat = (m.MediaCategory ?? "").toLowerCase();
  const desc = (m.ShortDescription ?? "").toLowerCase();
  return /floor\s*plan/.test(cat) || /floor\s*plan/.test(desc);
}

function isPhoto(m: ResoMedia): boolean {
  const cat = (m.MediaCategory ?? "").toLowerCase();
  // Default-to-photo when uncategorized but a URL exists; never count floor plans.
  if (isFloorPlan(m)) return false;
  return cat === "" || cat.includes("photo") || cat.includes("image");
}

/**
 * Map a RESO Property record (optionally with expanded Media) to the normalized
 * ListingFacts the cross-reference engine consumes. Pure and deterministic.
 * Returns null without a usable listing key. Never fabricates missing facts —
 * absent fields stay null.
 */
export function resoPropertyToFacts(r: ResoProperty, media: ResoMedia[] = []): ListingFacts | null {
  const key = r.ListingKey || r.ListingId;
  if (!key) return null;

  const all = media.length ? media : r.Media ?? [];
  const floorPlan = all.find(isFloorPlan);
  const photos = all
    .filter(isPhoto)
    .filter((m) => typeof m.MediaURL === "string" && m.MediaURL)
    .sort((a, b) => (a.Order ?? 0) - (b.Order ?? 0))
    .map((m) => m.MediaURL as string);

  const lat = num(r.Latitude);
  const lng = num(r.Longitude);
  const updated = r.ModificationTimestamp ? Date.parse(r.ModificationTimestamp) : Date.now();

  return {
    listingKey: key,
    sourceMls: "", // filled by caller (which MLS this came from)
    status: r.StandardStatus || "Unknown",
    listPrice: num(r.ListPrice),
    beds: num(r.BedroomsTotal),
    baths: num(r.BathroomsTotalInteger),
    sqft: num(r.LivingArea),
    lotAcres: num(r.LotSizeAcres),
    yearBuilt: num(r.YearBuilt),
    coords: lat != null && lng != null ? { lat, lng } : null,
    address: composedAddress(r),
    floorPlanUrl: floorPlan?.MediaURL ?? null,
    photoUrls: photos,
    updatedAt: Number.isNaN(updated) ? Date.now() : updated,
  };
}

function composedAddress(r: ResoProperty): string {
  if (r.UnparsedAddress && r.UnparsedAddress.trim()) return r.UnparsedAddress.trim();
  const line = [r.StreetNumber, r.StreetDirPrefix, r.StreetName, r.StreetSuffix].filter(Boolean).join(" ").trim();
  const tail = [r.City, r.StateOrProvince, r.PostalCode].filter(Boolean).join(", ");
  return [line, tail].filter(Boolean).join(", ") || "Address unavailable";
}

export function resoToListing(r: ResoProperty, sourceMls: string): HotSheetListing | null {
  const sourceId = r.ListingKey || r.ListingId;
  if (!sourceId) return null;
  const updatedAt = r.ModificationTimestamp ? Date.parse(r.ModificationTimestamp) : Date.now();
  return {
    key: listingKey(sourceMls, sourceId),
    sourceMls,
    sourceId,
    address: composedAddress(r),
    price: typeof r.ListPrice === "number" ? r.ListPrice : 0,
    beds: typeof r.BedroomsTotal === "number" ? r.BedroomsTotal : 0,
    baths: typeof r.BathroomsTotalInteger === "number" ? r.BathroomsTotalInteger : 0,
    sqft: typeof r.LivingArea === "number" ? r.LivingArea : 0,
    status: r.StandardStatus || "Unknown",
    updatedAt: Number.isNaN(updatedAt) ? Date.now() : updatedAt,
    privateRemarks: r.PrivateRemarks,
    showingInstructions: r.ShowingInstructions,
    demo: false, // real feed data is never demo
  };
}

export function resoToEvent(
  r: ResoProperty,
  sourceMls: string,
  changeType: HotSheetChangeType = "update",
): HotSheetEvent | null {
  const listing = resoToListing(r, sourceMls);
  if (!listing) return null;
  return {
    eventId: `${listing.key}:${listing.updatedAt}:${changeType}`,
    sourceMls,
    sourceId: listing.sourceId,
    changeType,
    at: listing.updatedAt,
    listing,
  };
}

/** Map a RESO OData `value` array to hot-sheet events. */
export function resoBatchToEvents(records: ResoProperty[], sourceMls: string): HotSheetEvent[] {
  return records.map((r) => resoToEvent(r, sourceMls)).filter((e): e is HotSheetEvent => e != null);
}

// ---- RESO Property → catalog Property ---------------------------------------

function unknownVastu(): PropertyVastu {
  const none = <T>(): VastuAttribute<T> => ({ value: null, confidence: 0, source: "unknown" });
  return {
    facingDirection: none(),
    entranceDirection: none(),
    lotShape: none(),
    roadPosition: none(),
    openSpaceNE: none(),
    kitchenZone: none(),
    primaryBedroomZone: none(),
    bathroomZones: none(),
    staircaseZone: none(),
    brahmasthan: none(),
    garageZone: none(),
    waterFeatures: none(),
  };
}

function resoHomeType(r: ResoProperty): HomeType {
  const t = `${r.PropertySubType ?? ""} ${r.PropertyType ?? ""}`.toLowerCase();
  if (t.includes("townho")) return "townhouse";
  if (t.includes("condo") || t.includes("apartment")) return "condo";
  return "single_family";
}

/**
 * Map a licensed RESO listing to the app's catalog Property so it can be browsed,
 * scored and auto-matched like any other home. Pure and deterministic.
 * Returns null without a key, a positive price, or coordinates (an honest card
 * needs all three). Vastu is NEVER inferred from listing data: every attribute
 * stays unknown until orientation is confirmed for the home.
 */
export function resoToProperty(
  r: ResoProperty,
  opts: { sourceMls: string; driveMinutes: number | null },
): Property | null {
  const key = r.ListingKey || r.ListingId;
  if (!key) return null;
  const price = num(r.ListPrice);
  if (price == null || price <= 0) return null;
  const lat = num(r.Latitude);
  const lng = num(r.Longitude);
  if (lat == null || lng == null) return null;

  const facts = resoPropertyToFacts(r);
  const line1 =
    [r.StreetNumber, r.StreetDirPrefix, r.StreetName, r.StreetSuffix].filter(Boolean).join(" ").trim() ||
    (r.UnparsedAddress ?? "").split(",")[0].trim() ||
    "Address unavailable";
  const style = Array.isArray(r.ArchitecturalStyle) ? r.ArchitecturalStyle[0] : r.ArchitecturalStyle;
  const photos = facts?.photoUrls ?? [];
  const garage = num(r.GarageSpaces) ?? 0;

  return {
    id: `mls-${opts.sourceMls}-${key}`,
    address: {
      line1,
      city: r.City ?? "",
      state: r.StateOrProvince ?? "",
      zip: r.PostalCode ?? "",
      neighborhood: r.SubdivisionName || (r.CountyOrParish ?? "").replace(/ County$/i, "") || r.City || "",
    },
    price: Math.round(price),
    // Disclosed stand-in: list price, not an independent valuation.
    estimatedValue: Math.round(price),
    beds: num(r.BedroomsTotal) ?? 0,
    baths: num(r.BathroomsTotalInteger) ?? 0,
    sqft: num(r.LivingArea) ?? 0,
    lotAcres: num(r.LotSizeAcres) ?? 0,
    yearBuilt: num(r.YearBuilt) ?? 0,
    homeType: resoHomeType(r),
    style: style || r.PropertySubType || "unknown",
    newConstruction: r.NewConstructionYN === true,
    pool: r.PoolPrivateYN === true,
    garageSpaces: garage,
    // RESO doesn't carry garage entry side; leave the neutral value rather than guess.
    garageType: "none",
    privacy: "moderate",
    heroImage: photos[0] ?? "",
    images: photos,
    coords: { lat, lng },
    driveMinutes: opts.driveMinutes,
    listingUrl: null,
    vastu: unknownVastu(),
    isDemo: false,
    source: "mls",
    comps: [],
    listingFloorPlanUrl: facts?.floorPlanUrl ?? null,
    details: resoDetails(r),
  };
}

// ---- RESO Property → Hot Sheet observation ------------------------------------

import type { ListingObservation, ListedAt } from "@/domain/activity";
import type { PropertyDetails, Evidence } from "@/domain/evidence";
import type { Cardinal8 } from "@/domain/types";

/** "YYYY-MM-DD" → UTC ms of 00:00 America/New_York that day (date precision). */
export function etDateToUtc(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim().slice(0, 10));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = Date.UTC(y, mo - 1, d, 12);
  const etHour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hour12: false }).format(probe));
  return Date.UTC(y, mo - 1, d, 12 - etHour);
}

/**
 * Listed-at with honest precision: OnMarketTimestamp (datetime) → OnMarketDate
 * (date) → ListingContractDate (date) → unknown. Never ModificationTimestamp.
 */
export function resoListedAt(r: ResoProperty): ListedAt {
  const ts = r.OnMarketTimestamp ? Date.parse(r.OnMarketTimestamp) : NaN;
  if (Number.isFinite(ts)) return { value: ts, precision: "datetime", field: "OnMarketTimestamp" };
  for (const field of ["OnMarketDate", "ListingContractDate"] as const) {
    const v = r[field] ? etDateToUtc(r[field]!) : null;
    if (v != null) return { value: v, precision: "date", field };
  }
  return { value: null, precision: "unknown", field: null };
}

const tsOrNull = (s?: string) => {
  const v = s ? Date.parse(s) : NaN;
  return Number.isFinite(v) ? v : null;
};

export function resoToObservation(r: ResoProperty, sourceMls: string, propertyId: string | null): ListingObservation | null {
  const key = r.ListingKey || r.ListingId;
  if (!key) return null;
  const facts = resoPropertyToFacts(r);
  return {
    key: `${sourceMls}:${key}`,
    sourceMls,
    sourceId: key,
    propertyId,
    address: facts?.address ?? "Address unavailable",
    city: r.City ?? "",
    price: num(r.ListPrice),
    beds: num(r.BedroomsTotal),
    baths: num(r.BathroomsTotalInteger),
    sqft: num(r.LivingArea),
    status: r.StandardStatus ?? null,
    listedAt: resoListedAt(r),
    modifiedAt: tsOrNull(r.ModificationTimestamp),
    photoUrl: facts?.photoUrls[0] ?? null,
    demo: false,
    priceChangedAt: tsOrNull(r.PriceChangeTimestamp),
    statusChangedAt: tsOrNull(r.StatusChangeTimestamp),
  };
}

const FACES: Record<string, Cardinal8> = {
  north: "N", south: "S", east: "E", west: "W", northeast: "NE", northwest: "NW", southeast: "SE", southwest: "SW",
  n: "N", s: "S", e: "E", w: "W", ne: "NE", nw: "NW", se: "SE", sw: "SW",
};

/** Structured MLS layout fields → evidence (reported, source mls). Absent = omitted. */
export function resoDetails(r: ResoProperty, observedAt: number | null = null): PropertyDetails {
  const rep = <T,>(v: T | null | undefined): Evidence<T> | undefined =>
    v == null ? undefined : { value: v, state: "reported", source: "mls", observedAt };
  const freq = (r.AssociationFeeFrequency ?? "").toLowerCase();
  const fee = num(r.AssociationFee);
  const monthly = fee == null ? null : freq === "monthly" ? fee : freq === "quarterly" ? Math.round(fee / 3) : freq === "annually" ? Math.round(fee / 12) : null;
  const faces = r.DirectionFaces ? FACES[r.DirectionFaces.trim().toLowerCase().replace(/[^a-z]/g, "")] : undefined;
  const out: PropertyDetails = {
    bedroomsMain: rep(num(r.MainLevelBedrooms)),
    stories: rep(num(r.StoriesTotal)),
    privatePool: rep(typeof r.PoolPrivateYN === "boolean" ? r.PoolPrivateYN : null),
    communityPool: rep(typeof r.PoolCommunityYN === "boolean" ? r.PoolCommunityYN : null),
    hoaMonthly: rep(monthly),
    garageSpaces: rep(num(r.GarageSpaces)),
    // DirectionFaces is listing-agent reported; kept as reported MLS evidence, separate
    // from any GIS estimate (disagreement surfaces as a conflict).
    facing: rep(faces ?? null),
  };
  for (const k of Object.keys(out) as (keyof PropertyDetails)[]) if (out[k] === undefined) delete out[k];
  return out;
}
