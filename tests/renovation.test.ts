import { describe, expect, it } from "vitest";
import { renovationIdeas, totalUserCosts } from "@/domain/renovation";
import type { EvidenceMap } from "@/domain/evidence";

const ev = (value: unknown, state: "confirmed" | "reported" | "estimated" | "unknown" = "reported") => ({ value, state, source: "mls" as const, observedAt: null });
const m = (o: Record<string, ReturnType<typeof ev>>) => o as unknown as EvidenceMap;

describe("renovation ideas", () => {
  it("uses only accepted evidence", () => {
    const ideas = renovationIdeas(m({ bedroomsMain: ev(2), primaryLevel: ev("main"), fullBathMain: ev(true), yearBuilt: ev(1998), garageSpaces: ev(3), basement: ev(false), stepFreeEntry: ev(true), sqft: ev(2400) }), 2026);
    const by = Object.fromEntries(ideas.map((i) => [i.id, i.status]));
    expect(by).toEqual({ office: "concept", guest: "present", kitchen: "concept", garage: "needs_pro" });
  });
  it("treats estimates as unknown and asks the right question", () => {
    const ideas = renovationIdeas(m({ bedroomsMain: ev(3, "estimated") }), 2026);
    const office = ideas.find((i) => i.id === "office")!;
    expect(office.status).toBe("unknown");
    expect(office.ask).toMatch(/main level/);
    expect(ideas.every((i) => i.status !== "present")).toBe(true);
  });
  it("only totals ranges the user entered", () => {
    expect(totalUserCosts({ a: { low: 1000, high: 3000 }, b: { low: 5, high: 1 } }, ["a", "b", "c"])).toEqual({ low: 1000, high: 3000, unknown: 2 });
  });
});
