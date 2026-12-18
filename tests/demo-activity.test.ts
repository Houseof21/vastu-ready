import { describe, it, expect } from "vitest";
import { buildDemoActivity, etMidnight } from "@/data/demo-activity";
import { chronologicalListings } from "@/domain/activity";

const NOW = Date.UTC(2026, 11, 18, 17);

describe("demo activity (fictional, via the real engine)", () => {
  const s = buildDemoActivity(NOW);
  const evs = Object.values(s.events);
  it("is all demo-labeled", () => {
    expect(Object.values(s.records).every((r) => r.demo && r.sourceMls.endsWith("-demo"))).toBe(true);
  });
  it("produces each activity type once per change", () => {
    const types = evs.map((e) => e.type);
    expect(types.filter((t) => t === "price_change")).toHaveLength(2);
    expect(types.filter((t) => t === "back_on_market")).toHaveLength(1);
    expect(types.filter((t) => t === "status_change")).toHaveLength(1);
    expect(types).toContain("recently_discovered");
  });
  it("orders newest-listed first and keeps the undated listing separate", () => {
    const g = chronologicalListings(Object.values(s.records));
    expect(g.dated[0].sourceId).toBe("p-cardinal");
    expect(g.undated.map((r) => r.sourceId)).toEqual(["p-ember"]);
    const date = s.records["doorify-demo:p-greystone"].listedAt;
    expect(date.precision).toBe("date");
    expect(date.value).toBe(etMidnight(date.value!));
  });
  it("is deterministic for the same anchor", () => {
    expect(JSON.stringify(buildDemoActivity(NOW))).toBe(JSON.stringify(s));
  });
});
