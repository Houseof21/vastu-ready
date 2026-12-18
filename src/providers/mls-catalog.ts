import type { Property } from "@/domain/property";
import type { PropertyDataProvider, ManualPropertyInput, ListingIngestResult } from "./property";
import { MockPropertyProvider } from "./property";
import { getMapsProvider } from "./maps";
import { getToken, withTimeout } from "./mls/trestle";
import { resoToProperty, type ResoProperty } from "./mls/reso";
import type { MlsContext } from "./mls/types";

/**
 * Live MLS inventory as the app catalog (feed, saved searches, auto-match,
 * alerts). Uses the platform-level Trestle connection from env
 * (TRESTLE_CLIENT_ID/SECRET — the brokerage's approved Doorify license), not any
 * single agent's per-session credentials.
 *
 * Honesty: performs a real OAuth + OData query; never synthesizes listings. If the
 * feed errors or returns nothing, list() returns [] and the app layout falls back
 * to the clearly-labeled sample set. Vastu stays unknown per home until confirmed.
 *
 * Cached in-process (TRESTLE_CACHE_MINUTES, default 30) so a page view doesn't
 * cost a feed query.
 */

const DEST = { lat: 35.8366, lng: -78.6414 };
const SELECT =
  "ListingKey,ListingId,UnparsedAddress,StreetNumber,StreetDirPrefix,StreetName,StreetSuffix," +
  "City,StateOrProvince,PostalCode,CountyOrParish,SubdivisionName,ListPrice,BedroomsTotal," +
  "BathroomsTotalInteger,LivingArea,LotSizeAcres,YearBuilt,StandardStatus,ModificationTimestamp," +
  "Latitude,Longitude,PropertyType,PropertySubType,NewConstructionYN,PoolPrivateYN,GarageSpaces," +
  "OnMarketTimestamp,OnMarketDate,ListingContractDate,PriceChangeTimestamp,StatusChangeTimestamp," +
  "MainLevelBedrooms,StoriesTotal,PoolCommunityYN,AssociationFee,AssociationFeeFrequency,DirectionFaces";



const CTX: MlsContext = { ownerKey: "platform", mlsKey: "doorify", scope: null };
export const CATALOG_SELECT = SELECT;
export const PLATFORM_CTX = CTX;

export function isMlsCatalogConfigured(): boolean {
  return !!(process.env.TRESTLE_CLIENT_ID?.trim() && process.env.TRESTLE_CLIENT_SECRET?.trim());
}

function intEnv(raw: string | undefined, dflt: number, min: number, max: number): number {
  const n = raw != null ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
}

function esc(s: string): string {
  return s.replace(/'/g, "''");
}

/** OData filter for the configured market (pure; exported for tests). */
export function marketFilter(opts: { cities: string[]; counties: string[]; propertyType: string }): string {
  const parts = ["StandardStatus eq 'Active'", `PropertyType eq '${esc(opts.propertyType)}'`];
  const area: string[] = [
    ...opts.cities.map((c) => `City eq '${esc(c)}'`),
    ...opts.counties.map((c) => `CountyOrParish eq '${esc(c)}'`),
  ];
  if (area.length) parts.push(`(${area.join(" or ")})`);
  return parts.join(" and ");
}

export function list(raw: string | undefined): string[] {
  return (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

async function fetchCatalog(): Promise<Property[]> {
  const tok = await getToken(CTX);
  if ("error" in tok) throw new Error(tok.error);
  const limit = intEnv(process.env.TRESTLE_CATALOG_LIMIT, 200, 1, 1000);
  const filter = marketFilter({
    cities: list(process.env.TRESTLE_MARKET_CITIES ?? "Raleigh,Cary,Apex,Morrisville,Durham,Chapel Hill,Wake Forest,Holly Springs"),
    counties: list(process.env.TRESTLE_MARKET_COUNTIES),
    propertyType: process.env.TRESTLE_PROPERTY_TYPE ?? "Residential",
  });
  const pageSize = Math.min(limit, 200);
  const records: ResoProperty[] = [];
  let next: string | null =
    `${tok.apiBase}/Property?$top=${pageSize}&$orderby=ModificationTimestamp desc&$select=${SELECT}` +
    `&$expand=Media($select=MediaKey,MediaURL,MediaCategory,Order,ShortDescription)` +
    `&$filter=${encodeURIComponent(filter)}`;
  while (next && records.length < limit) {
    const url: string = next;
    const res = await withTimeout((signal) =>
      fetch(url, { signal, headers: { Authorization: `Bearer ${tok.token}`, Accept: "application/json" }, cache: "no-store" }),
    );
    if (!res.ok) throw new Error(`MLS catalog query failed (HTTP ${res.status})`);
    const body = (await res.json()) as { value?: ResoProperty[]; "@odata.nextLink"?: string };
    records.push(...(body.value ?? []));
    next = body["@odata.nextLink"] ?? null;
  }
  const maps = getMapsProvider();
  const mapped = await Promise.all(
    records.slice(0, limit).map(async (r) => {
      const coords =
        typeof r.Latitude === "number" && typeof r.Longitude === "number" ? { lat: r.Latitude, lng: r.Longitude } : null;
      const drive = coords ? await maps.driveMinutes(coords, DEST) : null;
      return resoToProperty(r, { sourceMls: "doorify", driveMinutes: drive });
    }),
  );
  return mapped.filter((p): p is Property => p != null);
}

let cache: { at: number; props: Property[] } | null = null;
let inFlight: Promise<Property[]> | null = null;

async function load(): Promise<Property[]> {
  const ttl = intEnv(process.env.TRESTLE_CACHE_MINUTES, 30, 0, 1440) * 60_000;
  if (cache && Date.now() - cache.at < ttl) return cache.props;
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const props = await fetchCatalog();
      cache = { at: Date.now(), props };
      return props;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

export const MlsCatalogProvider: PropertyDataProvider = {
  id: "mls",
  isMock: false,
  async list() {
    return load();
  },
  async get(id) {
    return (await load()).find((p) => p.id === id) ?? null;
  },
  async fromListingUrl(url: string): Promise<ListingIngestResult> {
    return MockPropertyProvider.fromListingUrl(url);
  },
  async fromManualEntry(input: ManualPropertyInput): Promise<Property> {
    return MockPropertyProvider.fromManualEntry(input);
  },
};
