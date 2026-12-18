import { describe, it, expect } from "vitest";
import { isDue, newMatches, alertEmail } from "@/domain/alerts";
import { emptySavedSearch } from "@/domain/search";
import type { AutoMatch } from "@/domain/auto-match";
import { DEMO_PROPERTIES } from "@/data/demo";

const NOW = Date.UTC(2026, 11, 17, 12);
const H = 3_600_000;
const search = (notify: "off" | "daily" | "instant") => ({ ...emptySavedSearch("s1"), name: "Cary 4bd", notify });
const m = (i: number): AutoMatch =>
  ({ property: DEMO_PROPERTIES[i], analysis: {} as AutoMatch["analysis"], rankScore: 80 - i, facingFit: i === 0 ? "match" : "unknown" }) as AutoMatch;

describe("alert scheduling", () => {
  it("never alerts when notify is off", () => {
    expect(isDue(search("off"), null, NOW)).toBe(false);
  });
  it("instant is due every run", () => {
    expect(isDue(search("instant"), NOW - 1, NOW)).toBe(true);
  });
  it("daily is due on first run and after ~a day", () => {
    expect(isDue(search("daily"), null, NOW)).toBe(true);
    expect(isDue(search("daily"), NOW - 6 * H, NOW)).toBe(false);
    expect(isDue(search("daily"), NOW - 21 * H, NOW)).toBe(true);
  });
});

describe("new-match selection", () => {
  it("skips homes already sent for this search, preserving rank order", () => {
    const sent = new Set([DEMO_PROPERTIES[0].id]);
    const out = newMatches([m(0), m(1), m(2)], sent);
    expect(out.map((x) => x.property.id)).toEqual([DEMO_PROPERTIES[1].id, DEMO_PROPERTIES[2].id]);
  });
  it("caps the batch size", () => {
    expect(newMatches([m(0), m(1), m(2)], new Set(), 2)).toHaveLength(2);
  });
});

describe("alert email", () => {
  it("links each home and labels unverified facing honestly", () => {
    const e = alertEmail({ searchName: "Cary 4bd", searchId: "s1", matches: [m(0), m(1)], appUrl: "https://app.test/" });
    expect(e.subject).toBe("2 new homes match “Cary 4bd”");
    expect(e.text).toContain(`https://app.test/property/${encodeURIComponent(DEMO_PROPERTIES[0].id)}`);
    expect(e.text).toContain("Facing match");
    expect(e.text).toContain("Facing to confirm");
    expect(e.html).toContain("https://app.test/searches/s1");
  });
  it("escapes HTML in user-provided names", () => {
    const e = alertEmail({ searchName: "<b>x</b>", searchId: "s1", matches: [m(0)], appUrl: "https://a" });
    expect(e.html).not.toContain("<b>x</b>");
    expect(e.subject).toContain("1 new home matches");
  });
});
