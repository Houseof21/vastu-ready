/** Conservative address identity checks: never equate nearby house numbers or
 * different street directions. A GIS point alone is not proof of address. */
const aliases: Record<string, string> = {
  STREET:"ST", AVENUE:"AVE", BOULEVARD:"BLVD", ROAD:"RD", DRIVE:"DR", LANE:"LN",
  COURT:"CT", CIRCLE:"CIR", PLACE:"PL", TERRACE:"TER", TRAIL:"TRL", PARKWAY:"PKWY",
  HIGHWAY:"HWY", NORTH:"N", SOUTH:"S", EAST:"E", WEST:"W", NORTHEAST:"NE",
  NORTHWEST:"NW", SOUTHEAST:"SE", SOUTHWEST:"SW", SQUARE:"SQ", CRESCENT:"CRES",
  CROSSING:"XING", POINT:"PT",
};
const suffixes = new Set(["ST","AVE","BLVD","RD","DR","LN","CT","CIR","PL","TER","TRL","PKWY","HWY","WAY","LOOP","RUN","PASS","PATH","ROW","WALK","SQ","CRES","XING","PT"]);
const directions = new Set(["N","S","E","W","NE","NW","SE","SW"]);
const words = (s: string) => s.toUpperCase().replace(/\./g,"").trim().split(/\s+/).filter(Boolean);
const normalize = (s: string[]) => s.map(w => aliases[w] ?? w);

/** Separate a street line from an optional comma-free locality. Unit-level
 * addresses are intentionally not auto-resolved against a building parcel. */
export function addressStreet(raw: string): string | null {
  if (/(?:\b(?:APT|UNIT|SUITE)\b|#)/i.test(raw)) return null;
  const line = raw.trim().split(",")[0] ?? "";
  const tokens = normalize(words(line));
  if (!/^\d+[A-Z]?$/.test(tokens[0] ?? "")) return null;
  if (tokens.length < 3) return null;
  const suffix = tokens.findIndex((w,i) => i >= 2 && suffixes.has(w));
  if (suffix < 0) return null;
  const end = suffix + (directions.has(tokens[suffix+1] ?? "") ? 2 : 1);
  // A comma-separated street line may not contain extra words (e.g. unlabelled unit).
  if (raw.includes(",") && end !== tokens.length) return null;
  return tokens.slice(0,end).join(" ");
}
export const zipOf = (s: string) => s.match(/\b\d{5}(?:-\d{4})?\s*$/)?.[0]?.slice(0,5) ?? null;
export function sameStreetAddress(requested: string, candidate: string): boolean {
  const a = addressStreet(requested), b = addressStreet(candidate);
  return a !== null && a === b;
}
export function parcelMatchesAddress(requested: string, parcel: {siteAddress:string|null; city:string|null; zip:string|null}): boolean {
  if (!parcel.siteAddress || !sameStreetAddress(requested, parcel.siteAddress)) return false;
  const zip = zipOf(requested);
  if (zip && parcel.zip !== zip) return false;
  const city = requested.split(",")[1]?.trim();
  if (city && !/^[A-Z]{2}(?:\s|$)/i.test(city) && !/^\d/.test(city)) {
    if (!parcel.city || words(parcel.city).join(" ") !== words(city).join(" ")) return false;
  }
  return true;
}
