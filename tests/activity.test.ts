import { describe, it, expect } from "vitest";
import {
  chronologicalListings, compareChronology, compareEvents, diffObservation, emptyActivity, emptyReview, ingest,
  isListingUnreviewed, listingInWindow, markReviewed, markSeen, pageAfter, sanitizeReview, startVisit, undoReview,
  classifyFirstSeen, type ListingObservation, type ListingRecord,
} from "@/domain/activity";

// Wed 2026-12-16 10:00 ET = 15:00Z; Thu 2026-12-17 09:00 ET = 14:00Z; Fri 2026-12-18
const WED10 = Date.UTC(2026, 11, 16, 15);
const THU9 = Date.UTC(2026, 11, 17, 14);
const FRI = Date.UTC(2026, 11, 18, 16);
const H = 3_600_000;

const obs = (key: string, listed: number | null, o: Partial<ListingObservation> = {}): ListingObservation => ({
  key, sourceMls: "doorify", sourceId: key, propertyId: null, address: `${key} Main St`, city: "Cary",
  price: 600_000, beds: 4, baths: 3, sqft: 2500, status: "Active",
  listedAt: { value: listed, precision: listed == null ? "unknown" : "datetime", field: listed == null ? null : "OnMarketTimestamp" },
  modifiedAt: listed, photoUrl: null, demo: false, ...o,
});

describe("AT-1 chronology", () => {
  it("Thursday 9am sorts before Wednesday 10am; a Friday photo edit doesn't rerank Wednesday", () => {
    let s = ingest(emptyActivity(), [obs("WED", WED10), obs("THU", THU9)], THU9 + H);
    s = ingest(s, [obs("WED", WED10, { modifiedAt: FRI })], FRI); // photo change only
    const { dated } = chronologicalListings(Object.values(s.records));
    expect(dated.map((r) => r.key)).toEqual(["THU", "WED"]);
    expect(s.records.WED.listedAt.value).toBe(WED10);
    expect(s.records.WED.modifiedAt).toBe(FRI);
    expect(Object.values(s.events).filter((e) => e.listingKey === "WED")).toHaveLength(1); // only its new_listing
  });
  it("date-only listings stay date-only and sort after timed listings on the same day", () => {
    const dateOnly = obs("DATE", Date.UTC(2026, 11, 17, 5), { listedAt: { value: Date.UTC(2026, 11, 17, 5), precision: "date", field: "OnMarketDate" } });
    const s = ingest(emptyActivity(), [dateOnly, obs("THU", THU9)], FRI);
    const { dated } = chronologicalListings(Object.values(s.records));
    expect(dated.map((r) => r.key)).toEqual(["THU", "DATE"]);
    expect(s.records.DATE.listedAt.precision).toBe("date");
  });
  it("unknown listing dates go to a separate group, never ranked as new", () => {
    const s = ingest(emptyActivity(), [obs("UNK", null), obs("THU", THU9)], FRI);
    const g = chronologicalListings(Object.values(s.records));
    expect(g.dated.map((r) => r.key)).toEqual(["THU"]);
    expect(g.undated.map((r) => r.key)).toEqual(["UNK"]);
    expect(Object.values(s.events).find((e) => e.listingKey === "UNK")?.type).toBe("recently_discovered");
  });
  it("tied timestamps paginate stably; later arrivals don't duplicate or skip rows", () => {
    const tied = ["A", "B", "C", "D", "E"].map((k) => obs(k, THU9));
    let s = ingest(emptyActivity(), tied, FRI);
    const cmp = (a: ListingRecord, b: ListingRecord) => compareChronology(a, b);
    const sorted1 = chronologicalListings(Object.values(s.records)).dated;
    const p1 = pageAfter(sorted1, null, 2, cmp);
    expect(p1.items.map((r) => r.key)).toEqual(["A", "B"]);
    // a newer listing arrives before the user loads page 2
    s = ingest(s, [obs("NEW", FRI - H)], FRI + H);
    const sorted2 = chronologicalListings(Object.values(s.records)).dated;
    const p2 = pageAfter(sorted2, p1.next, 2, cmp);
    const p3 = pageAfter(sorted2, p2.next, 2, cmp);
    expect([...p1.items, ...p2.items, ...p3.items].map((r) => r.key)).toEqual(["A", "B", "C", "D", "E"]);
    expect(sorted2[0].key).toBe("NEW"); // available on refresh, without losing place
  });
});

describe("AT-2 events", () => {
  it("a price reduction appears once and doesn't reset chronology", () => {
    let s = ingest(emptyActivity(), [obs("X", WED10)], WED10 + H);
    s = ingest(s, [obs("X", WED10, { price: 575_000 })], THU9);
    s = ingest(s, [obs("X", WED10, { price: 575_000 })], FRI); // replay
    const evs = Object.values(s.events).filter((e) => e.type === "price_change");
    expect(evs).toHaveLength(1);
    expect(evs[0].priceDelta).toBe(-25_000);
    expect(evs[0].pricePct).toBe(-4.2);
    expect(evs[0].atSource).toBe("observed");
    expect(s.records.X.listedAt.value).toBe(WED10);
  });
  it("withdrawn → active is back on market; unknown prior status emits nothing", () => {
    let s = ingest(emptyActivity(), [obs("Y", WED10, { status: "Withdrawn" })], WED10 + H);
    s = ingest(s, [obs("Y", WED10, { status: "Active", statusChangedAt: THU9 })], FRI);
    const bom = Object.values(s.events).find((e) => e.type === "back_on_market")!;
    expect(bom.at).toBe(THU9);
    expect(bom.atSource).toBe("source");
    let u = ingest(emptyActivity(), [obs("Z", WED10, { status: null })], WED10 + H);
    u = ingest(u, [obs("Z", WED10, { status: "Pending" })], FRI);
    expect(Object.values(u.events).some((e) => e.type === "status_change")).toBe(false);
  });
  it("a newly ingested older listing is recently discovered, not a fabricated new listing", () => {
    const old = Date.UTC(2026, 10, 1, 15);
    let s = ingest(emptyActivity(), [obs("FIRST", THU9)], THU9 + H);
    s = ingest(s, [obs("OLD", old)], FRI);
    const e = Object.values(s.events).find((x) => x.listingKey === "OLD")!;
    expect(e.type).toBe("recently_discovered");
    expect(e.at).toBe(FRI);
    expect(classifyFirstSeen({ value: FRI - H, precision: "datetime", field: null }, FRI, THU9)).toBe("new_listing");
  });
  it("diffObservation never mutates the prior record", () => {
    const first = diffObservation(null, obs("M", WED10), WED10, null).record;
    const copy = JSON.stringify(first);
    diffObservation(first, obs("M", WED10, { price: 1 }), FRI, null);
    expect(JSON.stringify(first)).toBe(copy);
  });
  it("events sort newest first with a stable tie-break", () => {
    const s = ingest(emptyActivity(), [obs("B", THU9), obs("A", THU9)], FRI);
    expect(Object.values(s.events).sort(compareEvents).map((e) => e.listingKey)).toEqual(["A", "B"]);
  });
});

describe("AT-3 review state", () => {
  const s0 = ingest(emptyActivity(), [obs("R", WED10)], WED10 + H);
  const events = () => Object.values(s0.events);
  it("opening marks seen, not reviewed", () => {
    const r = markSeen(emptyReview(), "R", FRI);
    expect(r.seen.R).toBe(FRI);
    expect(isListingUnreviewed(r, "R", events())).toBe(true);
  });
  it("explicit review + undo", () => {
    const ids = events().map((e) => e.id);
    const r = markReviewed(emptyReview(), ids, FRI);
    expect(isListingUnreviewed(r, "R", events())).toBe(false);
    expect(isListingUnreviewed(undoReview(r), "R", events())).toBe(true);
  });
  it("new activity on a reviewed listing is unreviewed again", () => {
    const r = markReviewed(emptyReview(), events().map((e) => e.id), FRI);
    const s1 = ingest(s0, [obs("R", WED10, { price: 590_000 })], FRI + H);
    expect(isListingUnreviewed(r, "R", Object.values(s1.events))).toBe(true);
  });
  it("bulk review marks only the ids in the chosen scope", () => {
    const s = ingest(emptyActivity(), ["P1", "P2", "P3"].map((k) => obs(k, THU9)), FRI);
    const all = Object.values(s.events);
    const page = all.slice(0, 2).map((e) => e.id);
    const r = markReviewed(emptyReview(), page, FRI);
    expect(all.filter((e) => !r.reviewedEvents[e.id])).toHaveLength(1);
  });
  it("'since last visit' baseline is stable within a session and moves next session", () => {
    let r = startVisit(emptyReview(), THU9);
    expect(r.sessionBaseline).toBeNull();
    r = startVisit(r, THU9 + 10 * 60_000); // same session
    expect(r.sessionBaseline).toBeNull();
    r = startVisit(r, FRI); // new session
    expect(r.sessionBaseline).toBe(THU9 + 10 * 60_000);
    const rec = s0.records.R;
    expect(listingInWindow(rec, { kind: "since_visit", since: r.sessionBaseline }, FRI)).toBe(false);
  });
  it("persisted state is sanitized and per-user (no shared fields)", () => {
    const r = sanitizeReview({ seen: { a: 1, b: "x" }, reviewedEvents: null, evil: { other: 1 } });
    expect(r.seen).toEqual({ a: 1 });
    expect(Object.keys(r)).not.toContain("evil");
  });
});
