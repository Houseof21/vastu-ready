import { describe, expect, it } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ListingRow } from "@/components/hotsheet/hot-sheet-v2";
import { DEMO_PROPERTIES } from "@/data/demo";
import type { ListingRecord } from "@/domain/activity";

const base = DEMO_PROPERTIES[0];
const record = (demo: boolean): ListingRecord =>
  ({
    key: "mls:1",
    sourceMls: "mls",
    sourceId: "1",
    propertyId: base.id,
    address: "1 Test Ln",
    city: "Raleigh",
    price: 500000,
    beds: 3,
    baths: 2,
    sqft: 2000,
    status: "Active",
    listedAt: { value: Date.now(), precision: "datetime", field: "OnMarketTimestamp" },
    modifiedAt: null,
    firstObservedAt: Date.now(),
    lastObservedAt: Date.now(),
    demo,
  }) as unknown as ListingRecord;
const noop = () => {};
const render = (images: string[], demo = false) =>
  renderToStaticMarkup(
    <ListingRow
      r={record(demo)}
      p={{ ...base, images }}
      evs={[]}
      reviewed={{}}
      matches={null}
      expanded={false}
      onExpand={noop}
      onSeen={noop}
      onReview={noop}
      onDismiss={noop}
      saved={false}
      onSave={noop}
    />,
  );

describe("Hot Sheet photos", () => {
  it("shows the listing's first photo as the thumbnail, with a photo count", () => {
    const html = render(["https://media.example.com/a.jpg", "https://media.example.com/b.jpg", "https://media.example.com/c.jpg"]);
    expect(html).toContain('src="https://media.example.com/a.jpg"');
    expect(html).toContain("3 photos");
  });
  it("a single photo shows without a count button", () => {
    const html = render(["https://media.example.com/a.jpg"]);
    expect(html).toContain('src="https://media.example.com/a.jpg"');
    expect(html).not.toContain(" photos</button>");
  });
  it("no photos: drawn placeholder and an honest label, never a stock photo", () => {
    expect(render([], true)).toContain("Illustration, no photos");
    const live = render([]);
    expect(live).toContain("No photos from this source");
    expect(live).not.toContain("<img");
  });
  it("ignores non-https photo links", () => {
    const html = render(["http://insecure.example.com/a.jpg", "javascript:alert(1)"]);
    expect(html).not.toContain("insecure.example.com");
    expect(html).not.toContain("javascript:");
  });
});
