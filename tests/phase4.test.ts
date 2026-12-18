import { describe, it, expect } from "vitest";
import { monthlyPI, ownershipCost, DEFAULT_COST_ASSUMPTIONS } from "@/domain/ownership-cost";
import { newTransaction, setDue, toggleDone, itemState } from "@/domain/transaction";
import { matchBuilds, type Inventory } from "@/domain/builder";
import { emptyCriteria, type SearchCriteria } from "@/domain/criteria";

describe("ownership cost (fixture-checked)", () => {
  it("P&I matches the standard amortization formula", () => {
    expect(monthlyPI(320_000, 6.5, 30)).toBe(2022.62);
    expect(monthlyPI(120_000, 0, 10)).toBe(1000);
    expect(monthlyPI(0, 6.5, 30)).toBe(0);
  });
  it("itemizes provided vs estimated lines and adds PMI only under 20% down", () => {
    const r = ownershipCost({ ...DEFAULT_COST_ASSUMPTIONS, price: 400_000, taxesAnnual: { value: 3600, basis: "provided" }, hoaMonthly: { value: 75, basis: "provided" } });
    expect(r.downAmount).toBe(80_000);
    expect(r.lines.find((l) => l.label === "Property taxes")).toMatchObject({ monthly: 300, basis: "provided" });
    expect(r.lines.some((l) => l.label.startsWith("Mortgage insurance"))).toBe(false);
    const total = r.lines.reduce((s, l) => s + l.monthly, 0);
    expect(r.totalMonthly).toBeCloseTo(total, 2);
    const low = ownershipCost({ ...DEFAULT_COST_ASSUMPTIONS, price: 400_000, downPayment: { kind: "percent", value: 5 }, taxesAnnual: null, hoaMonthly: null });
    expect(low.lines.some((l) => l.label.startsWith("Mortgage insurance"))).toBe(true);
    expect(low.warnings).toContain("HOA dues unknown — not included.");
    expect(low.lines.find((l) => l.label === "Property taxes")?.basis).toBe("estimate");
  });
});

describe("transaction checklist", () => {
  it("starts with no invented dates and requires a source for each date", () => {
    let tx = newTransaction("p1", 0);
    expect(tx.items.every((i) => i.due === null)).toBe(true);
    expect(setDue(tx, "tx-3", "2026-12-22", null, 1)).toBe(tx);
    expect(setDue(tx, "tx-3", "12/22/2026", "contract", 1)).toBe(tx);
    tx = setDue(tx, "tx-3", "2026-12-22", "contract", 1);
    expect(tx.items[3]).toMatchObject({ due: "2026-12-22", dueSource: "contract" });
    expect(tx.history.at(-1)?.text).toMatch(/from contract/);
  });
  it("derives state from entered dates only", () => {
    const tx = setDue(newTransaction(null, 0), "tx-0", "2026-12-20", "agent", 1);
    expect(itemState(tx.items[0], "2026-12-18")).toBe("due_soon");
    expect(itemState(tx.items[0], "2026-12-21")).toBe("overdue");
    expect(itemState(tx.items[1], "2026-12-18")).toBe("no_date");
    expect(itemState(toggleDone(tx, "tx-0", 2).items[0], "2026-12-21")).toBe("done");
  });
});

describe("new construction matching", () => {
  const inv: Inventory = {
    asOf: 0,
    source: "demo",
    demo: true,
    plans: [{ id: "A", builder: "B", name: "Aspen", basePrice: 600_000, beds: 4, baths: 3, sqft: 2800, stories: 2, primaryLevel: "main", bedroomsMain: 2, garageSpaces: 2 }],
    lots: [
      { id: "L1", community: "C", city: "Apex", lotNumber: "1", premium: 20_000, status: "available", frontage: "E" },
      { id: "L2", community: "C", city: "Apex", lotNumber: "2", premium: 0, status: "available", frontage: "N" },
      { id: "L3", community: "C", city: "Apex", lotNumber: "3", premium: 0, status: "sold", frontage: "E" },
    ],
    compat: [{ lotId: "L1", planId: "A", buildable: "confirmed", installedFacing: "E" }],
  };
  const c: SearchCriteria = { ...emptyCriteria(), vastuEnabled: true, rules: [
    { id: "f", field: "facing", mode: "required", test: { kind: "oneOf", values: ["E", "N"] } },
    { id: "m", field: "bedroomsMain", mode: "required", test: { kind: "range", min: 2 } },
    { id: "p", field: "price", mode: "required", test: { kind: "range", max: 650_000 } },
  ] };
  it("confirmed only when the builder confirmed buildability and installed facing", () => {
    const r = matchBuilds(c, inv, 0);
    expect(r.map((x) => `${x.lot.id}:${x.match.bucket}`)).toEqual(["L1:confirmed", "L2:potential"]);
  });
  it("lot frontage alone never becomes house facing; itemized price; sold lots excluded", () => {
    const l2 = matchBuilds(c, inv, 0).find((x) => x.lot.id === "L2")!;
    expect(l2.match.unresolved.map((u) => u.field)).toEqual(["facing"]);
    expect(l2.notes.join(" ")).toMatch(/fronts N; that isn't necessarily/);
    const l1 = matchBuilds(c, inv, 0).find((x) => x.lot.id === "L1")!;
    expect(l1.priceEstimate).toMatchObject({ base: 600_000, lotPremium: 20_000, total: 620_000 });
  });
  it("flags stale inventory", () => {
    expect(matchBuilds(c, inv, 40 * 86_400_000)[0].notes.join(" ")).toMatch(/more than 30 days old/);
  });
});
