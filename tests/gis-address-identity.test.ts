import { describe, expect, it, vi, beforeEach } from "vitest";
import { addressStreet, parcelMatchesAddress, sameStreetAddress } from "@/providers/gis/address-identity";
import { deriveOrientationFromAddress } from "@/providers/gis/orientation-from-gis";
import * as gis from "@/providers/gis/arcgis";

vi.mock("@/providers/gis/arcgis", async importOriginal => {
  const actual = await importOriginal<typeof import("@/providers/gis/arcgis")>();
  return { ...actual, geocode: vi.fn(), parcelAtPoint: vi.fn(), parcelBySiteAddress: vi.fn(), footprintForParcel: vi.fn(), streetsNearParcel: vi.fn(), footprintNearPoint: vi.fn() };
});

const pairs = [["625 Duke Dr","611 DUKE DR"],["5804 Caledonia St","1025 NORTHCLIFT DR"],["4925 Old Millcrest Ct","4905 OLD MILLCREST CT"],["3253 Anderson Dr","3241 ANDERSON DR"],["1404 Ivy Ln","1400 IVY LN"]];
const parcel = (siteAddress:string): gis.ParcelRecord => ({ siteAddress, city:"RALEIGH", zip:"27609", deedAcres:0.3, yearBuilt:2000, heatedAreaSqft:2000, assessedValue:500000, typeUse:"RES", ring:[[0,0],[100,0],[100,100],[0,100],[0,0]], approxMatch:true });
const address = (s:string) => s+", Raleigh, NC 27609";
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(gis.parcelBySiteAddress).mockResolvedValue(null);
});
describe("address identity protections", () => {
  it.each(pairs)("rejects adjacent/wrong parcel for %s", async (requested, wrong) => {
    vi.mocked(gis.geocode).mockResolvedValue({matchedAddress:address(requested),lng:-78.6,lat:35.8});
    vi.mocked(gis.parcelAtPoint).mockResolvedValue(parcel(wrong));
    const r = await deriveOrientationFromAddress(address(requested));
    expect(r.ok).toBe(false);
    expect(r.stage).toBe("parcel");
    expect(r.orientation).toBeUndefined();
    expect(gis.footprintForParcel).not.toHaveBeenCalled();
    expect(gis.footprintNearPoint).not.toHaveBeenCalled();
  });
  it("uses independently matched exact county site rather than wrong point parcel", async () => {
    const requested = address("625 Duke Dr");
    const geo = {matchedAddress:requested,lng:-78.6,lat:35.8};
    vi.mocked(gis.geocode).mockResolvedValue(geo);
    vi.mocked(gis.parcelAtPoint).mockResolvedValue(parcel("611 DUKE DR"));
    const correct = parcel("625 DUKE DR");
    vi.mocked(gis.parcelBySiteAddress).mockResolvedValue({geo,parcel:correct});
    vi.mocked(gis.footprintForParcel).mockResolvedValue(null);
    vi.mocked(gis.streetsNearParcel).mockResolvedValue([]);
    const r = await deriveOrientationFromAddress(requested);
    expect(r.stage).toBe("footprint");
    expect(r.parcel?.siteAddress).toBe("625 DUKE DR");
    expect(gis.footprintForParcel).toHaveBeenCalledWith(correct.ring);
  });
  it("accepts street suffix aliases but not different number, direction, ZIP, or city", () => {
    expect(addressStreet("625 Duke Drive, Raleigh, NC 27609")).toBe("625 DUKE DR");
    expect(sameStreetAddress("625 Duke Dr","625 DUKE DRIVE")).toBe(true);
    expect(sameStreetAddress("625 N Duke Dr","625 S Duke Dr")).toBe(false);
    expect(parcelMatchesAddress(address("625 Duke Dr"),{...parcel("625 DUKE DR"),zip:"27608"})).toBe(false);
    expect(parcelMatchesAddress(address("625 Duke Dr"),{...parcel("625 DUKE DR"),city:"CARY"})).toBe(false);
    expect(addressStreet("625 Duke Dr Apt 3, Raleigh, NC 27609")).toBeNull();
  });
});
