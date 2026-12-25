/**
 * Regression tests for the Dec 24 live-audit defects R-001…R-009.
 * Fixture is SYNTHETIC (made-up address and numbers shaped like a county lookup:
 * assessed value present, interior unknown, no comps, uncertain bearing). It is
 * not a real property and not ground truth.
 */
import { describe, it, expect } from "vitest";
import { recommendationResult, compareResult } from "@/ai/mock";
import { gisResultToProperty } from "@/providers/gis/to-property";
import type { GisOrientationResult } from "@/providers/gis/orientation-from-gis";
import { emptyOrientation } from "@/domain/orientation";
import { analyzeProperty, detectConstraints, detectViolations, personalFit, unresolvedRequirements, valueScore } from "@/domain/scoring";
import { analyzeVastu } from "@/domain/vastu/engine";
import { DEMO_PREFERENCES, getDemoProperty } from "@/data/demo";
import { priceDisplay, askingPrice } from "@/domain/money";
import { ev, propertyEvidence } from "@/domain/evidence";
import { homeFacts, homePrice } from "@/domain/workspace-display";
import type { SharedHome } from "@/domain/workspace";
import { emptyCriteria } from "@/domain/criteria";
import { evaluateMatch } from "@/domain/match";
import type { UserPreferences } from "@/domain/profile";

function syntheticCountyLookup(): GisOrientationResult {
  const o = emptyOrientation();
  o.frontageEstimate = { bearingDeg: 336, cardinal: "NW", northType: "true", uncertaintyDeg: 20, confirmed: false, source: "gis" };
  o.buildingFrontage = "NW";
  o.northType = "true";
  o.planNorthDeg = 0;
  o.needsConfirmation = ["no_entrance", "near_sector_boundary"];
  return {
    ok: true,
    stage: "complete",
    message: "ok",
    matchedAddress: "100 EXAMPLE LN, TESTVILLE, NC, 00000",
    coords: { lng: -78.6, lat: 35.8 },
    parcel: {
      siteAddress: "100 EXAMPLE LN",
      city: "TESTVILLE",
      zip: "00000",
      deedAcres: 0.33,
      yearBuilt: 1958,
      heatedAreaSqft: 5400,
      assessedValue: 1600000,
      typeUse: "SINGLFAM",
    },
    vastuExterior: {
      facingDirection: { value: "NW", confidence: 0.62, source: "satellite" },
      lotShape: { value: "regular", confidence: 0.7, source: "satellite" },
      roadPosition: { value: "corner", confidence: 0.55, source: "inference" },
      openSpaceNE: { value: "open", confidence: 0.5, source: "satellite" },
    },
    orientation: o,
    aerialUrl: null,
  } as unknown as GisOrientationResult;
}

/** A buyer with a budget below the assessed value and 4-bed / 3-bath minimums. */
function prefs(): UserPreferences {
  const p = structuredClone(DEMO_PREFERENCES);
  p.profile.maxBudget = 850_000;
  p.profile.minBeds = 4;
  p.profile.minBaths = 3;
  p.profile.minSqft = 2000;
  p.profile.minLotAcres = 0.25;
  p.vastu.dealbreakers = [...p.vastu.dealbreakers.filter((d) => d !== "over_budget"), "over_budget"];
  return p;
}

const home = () => gisResultToProperty(syntheticCountyLookup())!;
const analysis = () => analyzeProperty(home(), prefs(), "2026-12-24T00:00:00Z");

describe("R-001 unknown beds/baths are unresolved, not zero", () => {
  it("no bed/bath constraint fails, and both are listed as unresolved", () => {
    const keys = detectConstraints(home(), prefs()).map((c) => c.key);
    expect(keys).not.toContain("below_min_beds");
    expect(keys).not.toContain("below_min_baths");
    expect(unresolvedRequirements(home(), prefs())).toEqual(expect.arrayContaining(["Bedrooms", "Bathrooms"]));
    expect(propertyEvidence(home()).beds.state).toBe("unknown");
  });
  it("a fictional home with a known 3 beds still fails a 4-bed minimum", () => {
    const demo = structuredClone(getDemoProperty("p-cardinal")!);
    demo.beds = 3;
    expect(detectConstraints(demo, prefs()).map((c) => c.key)).toContain("below_min_beds");
  });
});

describe("R-002 assessed value is never an asking price or a budget input", () => {
  it("keeps the two money facts separate", () => {
    const p = home();
    expect(askingPrice(p)).toBeNull();
    expect(p.assessedValue).toBe(1_600_000);
    expect(propertyEvidence(p).price.state).toBe("unknown");
  });
  it("the header names the money type next to the number", () => {
    const d = priceDisplay(home());
    expect(d.primary).toBe("Asking price unknown");
    expect(d.secondary).toMatch(/County assessed value \$1,600,000/);
  });
  it("budget neither fails as a constraint nor as a dealbreaker", () => {
    const a = analysis();
    expect(a.constraints.map((c) => c.key)).not.toContain("over_budget");
    expect(a.violations.map((v) => v.dealbreaker)).not.toContain("over_budget");
    expect(a.unresolved).toContain("Asking price");
  });
  it("the verdict is 'needs verification', not a pass or a match", () => {
    expect(analysis().verdict.level).toBe("needs_verification");
  });
});

describe("R-003/R-004 no Vastu number from absent interior evidence", () => {
  it("assessment is insufficient and unknown categories are not counted", () => {
    const v = analyzeVastu(home().vastu, "balanced");
    expect(v.assessment?.state).toBe("insufficient_evidence");
    const unknown = v.categories.filter((c) => !c.known).map((c) => c.key);
    expect(unknown).toEqual(expect.arrayContaining(["kitchen", "primary_bedroom", "staircase", "garage", "brahmasthan"]));
    // unknown categories never become concerns with a severity
    expect(v.categories.filter((c) => !c.known && c.correctability != null)).toHaveLength(0);
  });
});

describe("R-005 water 'not noted' is not absence", () => {
  it("unknown water features are unknown, with honest wording", () => {
    const v = analyzeVastu(home().vastu, "balanced");
    const water = v.categories.find((c) => c.key === "water")!;
    expect(water.known).toBe(false);
    expect(water.explanation).toMatch(/not evidence that there are no water features/i);
  });
});

describe("R-006 no comparable sales → no value score", () => {
  it("live home without comps has no value score anywhere in the analysis", () => {
    expect(valueScore(home())).toBeNull();
    expect(analysis().scores.value).toBeNull();
  });
  it("demo homes with sample comps still score", () => {
    expect(valueScore(getDemoProperty("p-cardinal")!)).not.toBeNull();
  });
});

describe("R-007 correctability needs known conflicts", () => {
  it("insufficient evidence → no correctability number (never 100)", () => {
    expect(analysis().correctabilityScore).toBeNull();
  });
});

describe("R-008 frontage estimate is not the entrance", () => {
  it("the door bearing stays empty; the estimate lives separately", () => {
    const p = home();
    expect(p.orientation?.entranceFacing.bearingDeg ?? null).toBeNull();
    expect(p.orientation?.frontageEstimate?.bearingDeg).toBe(336);
    expect(p.vastu.entranceDirection.value).toBeNull();
    expect(propertyEvidence(p).entrance.state).toBe("unknown");
    // and the facing is an estimate, never confirmed
    expect(propertyEvidence(p).facing.state).not.toBe("confirmed");
  });
});

describe("personal fit only counts what's known", () => {
  it("reports partial coverage instead of scoring unknowns", () => {
    const pf = personalFit(home(), prefs().profile);
    expect(pf.coverage).toBeLessThan(1);
    expect(pf.coverage).toBeGreaterThan(0);
  });
});

describe("advisor respects incomplete property evidence", () => {
  it("does not turn a needs-verification verdict into a rejection", () => {
    const property = home();
    const a = analyzeProperty(property, prefs(), "2026-12-24T00:00:00Z");
    expect(a.verdict.level).toBe("needs_verification");
    const advice = recommendationResult({ property, analysis: a, prefs: prefs() });
    expect(advice.reasoning[0]).toMatch(/potential match/i);
    expect(advice.reasoning.join(" ")).not.toMatch(/I'd pass on this one/i);
    expect(advice.reasoning.join(" ")).toMatch(/asking price/i);
  });
  it("does not recommend an unresolved home just because it ranks first", () => {
    const property = home();
    const a = analyzeProperty(property, prefs(), "2026-12-24T00:00:00Z");
    expect(compareResult({ items: [{ property, analysis: a }], prefs: prefs() }).pickPropertyId).toBeNull();
  });
  it("does not recommend a rejected home", () => {
    const property = home();
    const a = analyzeProperty(property, prefs(), "2026-12-24T00:00:00Z");
    const rejected = { ...a, verdict: { level: "pass" as const, headline: "Pass" } };
    expect(compareResult({ items: [{ property, analysis: rejected }], prefs: prefs() }).pickPropertyId).toBeNull();
  });
});

describe("report and saved-search evidence agreement", () => {
  it("estimated commute cannot fail a required limit or a report dealbreaker", () => {
    const p = home();
    p.driveMinutes = 75;
    const pref = prefs();
    pref.vastu.dealbreakers = ["over_commute"];
    const e = propertyEvidence(p);
    expect(e.driveMinutes.state).toBe("estimated");
    const criteria = emptyCriteria();
    criteria.rules.push({ id: "commute", field: "driveMinutes", mode: "required", test: { kind: "range", max: 20 } });
    expect(evaluateMatch(criteria, e, { now: 0 }).bucket).toBe("potential");
    expect(detectViolations(p, pref)).toHaveLength(0);
    expect(unresolvedRequirements(p, pref)).toContain("Commute");
    pref.vastu.dealbreakers = [];
    expect(detectConstraints(p, pref).some(c => c.key === "over_commute")).toBe(false);
    p.driveMinutes = 5;
    expect(unresolvedRequirements(p, pref)).toContain("Commute");
  });

  it("a confirmed demo commute exceeding the limit still fails", () => {
    const p = structuredClone(getDemoProperty("p-cardinal")!);
    p.driveMinutes = 75;
    const pref = prefs();
    pref.vastu.dealbreakers = ["over_commute"];
    expect(detectViolations(p, pref).some(v => v.dealbreaker === "over_commute")).toBe(true);
  });

  it("conflicting entrance evidence remains unresolved rather than rejecting the home", () => {
    const p = home();
    p.vastu.facingDirection = { source: "manual", value: "S", confidence: 1 };
    p.details = { ...p.details, facing: ev("N", "confirmed", "buyer") };
    const pref = prefs();
    pref.vastu.dealbreakers = ["poor_orientation"];
    expect(propertyEvidence(p).facing.state).toBe("conflicting");
    expect(detectViolations(p, pref)).toHaveLength(0);
    expect(unresolvedRequirements(p, pref)).toContain("Facing (needs confirming)");
  });

  it("respects a buyer's explicitly accepted facing", () => {
    const p = home();
    p.vastu.facingDirection = { source: "manual", value: "S", confidence: 1 };
    const pref = prefs();
    pref.vastu.dealbreakers = ["poor_orientation"];
    pref.vastu.acceptableFacings = ["S"];
    expect(detectViolations(p, pref)).toHaveLength(0);
    pref.vastu.acceptableFacings = ["N"];
    expect(detectViolations(p, pref).some(v => v.dealbreaker === "poor_orientation")).toBe(true);
  });

  it("does not reject on estimated bathroom zones, center or road position", () => {
    const p = home();
    p.vastu.bathroomZones = { source: "inference", value: ["NE"], confidence: 0.5 };
    p.vastu.brahmasthan = { source: "inference", value: "obstructed", confidence: 0.5 };
    p.vastu.roadPosition = { source: "inference", value: "t_junction", confidence: 0.5 };
    const pref = prefs();
    pref.vastu.dealbreakers = ["bathroom_ne", "brahmasthan_obstructed", "t_junction"];
    expect(detectViolations(p, pref)).toHaveLength(0);
    expect(unresolvedRequirements(p, pref)).toEqual(expect.arrayContaining(["Bathroom zones (needs confirming)", "Center of home (needs confirming)", "Road position (needs confirming)"]));
    p.vastu.bathroomZones = { source: "manual", value: ["NE"], confidence: 1 };
    expect(detectViolations(p, pref).some(v => v.dealbreaker === "bathroom_ne")).toBe(true);
  });

  it("one unresolved hard requirement prevents a strong-match verdict", () => {
    const p = structuredClone(getDemoProperty("p-cardinal")!);
    const pref = structuredClone(DEMO_PREFERENCES);
    p.vastu.facingDirection = { source: "satellite", value: "N", confidence: 0.6 };
    expect(analyzeProperty(p, pref, "2026-12-24T00:00:00Z").verdict.level).toBe("needs_verification");
  });
});

describe("shared workspace displays unknown county facts consistently", () => {
  it("does not display missing bedrooms, baths or asking price as zero", () => {
    const p = home();
    const shared: SharedHome = { propertyId: p.id, addedBy: "realtor", at: 0, comments: [], reactions: {} };
    expect(homeFacts(shared, p)).toBe("5,400 sqft");
    expect(homePrice(shared, p)).toBe("Price not provided");
    p.sqft = 0;
    expect(homeFacts(shared, p)).toBe("Facts not provided");
  });
  it("retains real known facts in the fictional demo", () => {
    const p = structuredClone(getDemoProperty("p-cardinal")!);
    const shared: SharedHome = { propertyId: p.id, addedBy: "realtor", at: 0, comments: [], reactions: {} };
    expect(homeFacts(shared, p)).toContain("5 bd");
    expect(homePrice(shared, p)).toBe("$985,000");
  });
});
