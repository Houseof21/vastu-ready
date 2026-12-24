import { describe, expect, it } from "vitest";
import { emptyIntake, intakeExtras, intakeToCriteria, type IntakeAnswers } from "@/domain/intake";
import { validateCriteria } from "@/domain/criteria";

const base = (p: Partial<IntakeAnswers>): IntakeAnswers => ({ ...emptyIntake(), ...p });
const fields = (a: IntakeAnswers) => intakeToCriteria(a).criteria.rules.map((r) => `${r.field}:${r.mode}`);

describe("intake v3 — new questions", () => {
  it("home types, size, lot, HOA, basement, bath and community pool become rules", () => {
    const a = base({
      homeTypes: ["single_family", "townhouse"], sqftMin: 2400, lotMinAcres: 0.25, lotNeed: "preferred",
      hoa: "max", hoaMax: 150, basement: "avoid", fullBathMain: "required", communityPool: "want",
    });
    const { criteria } = intakeToCriteria(a);
    expect(fields(a)).toEqual(expect.arrayContaining([
      "homeType:required", "sqft:required", "lotAcres:preferred", "hoaMonthly:required", "basement:avoid", "fullBathMain:required", "communityPool:preferred",
    ]));
    expect(criteria.rules.find((r) => r.field === "hoaMonthly")?.test).toEqual({ kind: "range", max: 150 });
    expect(criteria.rules.find((r) => r.field === "basement")?.avoidHard).toBe(false);
    expect(validateCriteria(criteria).filter((i) => i.level === "error")).toEqual([]);
  });

  it("all three home types (or none) means no home-type filter; no HOA means max 0", () => {
    expect(fields(base({ homeTypes: ["single_family", "townhouse", "condo"] }))).not.toContain("homeType:required");
    expect(intakeToCriteria(base({ hoa: "none" })).criteria.rules[0]?.test).toEqual({ kind: "range", max: 0 });
  });

  it("main door direction only counts with Vastu on", () => {
    const entrance = { values: ["E" as const], need: "preferred" as const };
    expect(fields(base({ entrance }))).not.toContain("entrance:preferred");
    expect(fields(base({ entrance, vastu: { ...emptyIntake().vastu, enabled: true } }))).toContain("entrance:preferred");
  });

  it("wishlist, commutes, new-build notes and 'ask my agent' never become filters", () => {
    const a = base({
      wishlist: [{ key: "spice_kitchen", need: "required" }, { key: "fenced_yard", need: "preferred" }],
      commutes: [{ place: "  RTP ", maxMinutes: 25, mode: "drive" }, { place: "", maxMinutes: 10, mode: "walk" }],
      construction: "new_only",
      newBuild: { timing: "to_be_built", builderOrCommunity: "Example Builder", targetDate: "Aug 2027" },
      askAgent: ["Office on the main level"],
    });
    const { criteria, recap } = intakeToCriteria(a);
    expect(criteria.rules.map((r) => r.field)).toEqual(["newConstruction"]);
    expect(recap.join("\n")).toMatch(/Must have, agent to confirm — Spice \/ second prep kitchen \(not checked automatically yet\)/);
    expect(recap.join("\n")).toMatch(/Commute — RTP, up to 25 min by car \(noted for your agent; travel times aren't verified yet\)/);
    expect(recap.join("\n")).toMatch(/Ask my agent about — Office on the main level/);
    const x = intakeExtras(a);
    expect(x.commutes).toEqual([{ place: "RTP", maxMinutes: 25, mode: "drive" }]);
    expect(x.newBuild?.timing).toBe("to_be_built");
  });

  it("new-build notes are dropped when the buyer isn't looking at new construction", () => {
    const x = intakeExtras(base({ construction: "resale_only", newBuild: { timing: "quick", builderOrCommunity: "X", targetDate: "" } }));
    expect(x.newBuild).toBeNull();
  });

  it("unknown wishlist keys and duplicates are ignored", () => {
    const x = intakeExtras(base({ wishlist: [{ key: "island", need: "preferred" }, { key: "island", need: "required" }, { key: "moat" as never, need: "required" }] }));
    expect(x.wishlist).toEqual([{ key: "island", need: "preferred" }]);
  });
});

describe("intake v3 — family & multigenerational", () => {
  it("'at least N bedrooms on the main level' is a must-have and can raise the guest-room count", () => {
    const r = (p: Partial<IntakeAnswers>) => intakeToCriteria(base(p)).criteria.rules.find((x) => x.field === "bedroomsMain");
    expect(r({ mainBedsMin: 2 })).toMatchObject({ mode: "required", test: { kind: "range", min: 2 } });
    expect(r({ primaryOnMain: "required", guestOnMain: "preferred", mainBedsMin: 3 })).toMatchObject({ mode: "required", test: { min: 3 } });
    expect(r({ primaryOnMain: "required", guestOnMain: "preferred", mainBedsMin: 1 })).toMatchObject({ mode: "preferred", test: { min: 2 } });
    expect(r({ stories: "one", mainBedsMin: 2 })).toBeUndefined();
  });

  it("prayer room, second primary suite and in-law suite are notes for the agent, never filters", () => {
    const a = base({ wishlist: [{ key: "prayer_room", need: "required" }, { key: "second_primary", need: "preferred" }, { key: "in_law_suite", need: "preferred" }] });
    const { criteria, recap } = intakeToCriteria(a);
    expect(criteria.rules).toEqual([]);
    expect(recap.join("\n")).toMatch(/Must have, agent to confirm — Prayer, pooja or meditation room/);
    expect(intakeExtras(a).wishlist).toHaveLength(3);
  });
});

describe("intake v3 — skipping", () => {
  it("skipped sections add no rules and are listed for the agent", () => {
    const { criteria, recap } = intakeToCriteria(base({ skipped: ["Inside", "Commute"] }));
    expect(criteria.rules).toEqual([]);
    expect(recap.join("\n")).toMatch(/Skipped for now — Inside, Commute/);
  });
});
