import { describe, it, expect } from "vitest";
import { resoToProperty, type ResoProperty } from "@/providers/mls/reso";
import { marketFilter } from "@/providers/mls-catalog";

const base: ResoProperty = {
  ListingKey: "K1",
  StreetNumber: "5208",
  StreetName: "Oak Hollow",
  StreetSuffix: "Dr",
  City: "Raleigh",
  StateOrProvince: "NC",
  PostalCode: "27612",
  CountyOrParish: "Wake County",
  ListPrice: 615000,
  BedroomsTotal: 4,
  BathroomsTotalInteger: 3,
  LivingArea: 2850,
  LotSizeAcres: 0.42,
  YearBuilt: 2004,
  Latitude: 35.85,
  Longitude: -78.7,
  PropertySubType: "Townhouse",
  Media: [
    { MediaURL: "https://x/plan.jpg", MediaCategory: "Floor Plan" },
    { MediaURL: "https://x/2.jpg", MediaCategory: "Photo", Order: 2 },
    { MediaURL: "https://x/1.jpg", MediaCategory: "Photo", Order: 1 },
  ],
};

describe("resoToProperty", () => {
  it("maps facts, media and provenance without inventing Vastu", () => {
    const p = resoToProperty(base, { sourceMls: "doorify", driveMinutes: 18 })!;
    expect(p.id).toBe("mls-doorify-K1");
    expect(p.source).toBe("mls");
    expect(p.isDemo).toBe(false);
    expect(p.address.line1).toBe("5208 Oak Hollow Dr");
    expect(p.address.neighborhood).toBe("Wake");
    expect(p.homeType).toBe("townhouse");
    expect(p.heroImage).toBe("https://x/1.jpg");
    expect(p.images).toEqual(["https://x/1.jpg", "https://x/2.jpg"]);
    expect(p.listingFloorPlanUrl).toBe("https://x/plan.jpg");
    expect(p.driveMinutes).toBe(18);
    expect(p.vastu.facingDirection.value).toBeNull();
    expect(p.vastu.facingDirection.source).toBe("unknown");
  });

  it("rejects records missing key, price or coordinates", () => {
    expect(resoToProperty({ ...base, ListingKey: undefined }, { sourceMls: "d", driveMinutes: null })).toBeNull();
    expect(resoToProperty({ ...base, ListPrice: 0 }, { sourceMls: "d", driveMinutes: null })).toBeNull();
    expect(resoToProperty({ ...base, Latitude: undefined }, { sourceMls: "d", driveMinutes: null })).toBeNull();
  });

  it("leaves unknown numeric facts at zero rather than guessing", () => {
    const p = resoToProperty({ ...base, LivingArea: undefined, Media: [] }, { sourceMls: "d", driveMinutes: null })!;
    expect(p.sqft).toBe(0);
    expect(p.heroImage).toBe("");
    expect(p.listingFloorPlanUrl).toBeNull();
  });
});

describe("marketFilter", () => {
  it("scopes to active listings of a type in the market, escaping quotes", () => {
    expect(marketFilter({ cities: ["Raleigh", "O'Fallon"], counties: ["Wake"], propertyType: "Residential" })).toBe(
      "StandardStatus eq 'Active' and PropertyType eq 'Residential' and (City eq 'Raleigh' or City eq 'O''Fallon' or CountyOrParish eq 'Wake')",
    );
  });
  it("omits the area clause when no area is set", () => {
    expect(marketFilter({ cities: [], counties: [], propertyType: "Residential" })).toBe(
      "StandardStatus eq 'Active' and PropertyType eq 'Residential'",
    );
  });
});
