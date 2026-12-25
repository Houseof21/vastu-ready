import type { Cardinal8 } from "./types";
import type { CriterionRule, SearchCriteria } from "./criteria";
import { CRITERIA_SCHEMA_VERSION, describeRule } from "./criteria";

/**
 * Guided client intake (deterministic; no AI key required). Asks about PROPERTY
 * NEEDS only — never family status or other personal characteristics — and turns
 * answers into a draft profile plus a plain-English recap the buyer approves.
 */

export type Need = "required" | "preferred" | "no";

/** Ready / Renovation Potential / Custom Build: where a buyer is open to finding the home. */
export type OpportunityPaths = {
  ready: boolean;
  renovation: boolean;
  custom: boolean;
  /** Largest renovation the buyer would take on; null = not sure / not asked. */
  renovationScope: "cosmetic" | "kitchen_bath" | "layout" | "structural" | null;
};

export const RENOVATION_SCOPE_LABEL = {
  cosmetic: "Cosmetic only (paint, flooring, fixtures)",
  kitchen_bath: "Kitchen or bath remodel",
  layout: "Moderate layout changes",
  structural: "Structural changes or an addition",
} as const;

export type Construction = "either" | "new_preferred" | "new_only" | "resale_preferred" | "resale_only";
export const CONSTRUCTION_LABEL: Record<Construction, string> = {
  either: "Open to either",
  new_preferred: "Prefer new construction",
  new_only: "New construction only",
  resale_preferred: "Prefer an existing home",
  resale_only: "Existing homes only",
};

/** Features we can't check automatically yet: recorded for the agent, never shown as matched. */
export const WISHLIST = {
  inside: {
    open_plan: "Open floor plan",
    island: "Large kitchen island",
    pantry: "Walk-in pantry",
    spice_kitchen: "Spice / second prep kitchen",
    formal_dining: "Formal dining room",
    laundry_main: "Laundry on the main level",
    high_ceilings: "High ceilings",
    fireplace: "Fireplace",
    flex_room: "Gym, theater or bonus room",
  },
  family: {
    prayer_room: "Prayer, pooja or meditation room",
    second_primary: "Second primary suite",
    in_law_suite: "In-law suite or separate living area",
    separate_entrance: "Separate entrance for a suite",
    large_gathering: "Room for large family gatherings",
    gas_cooking: "Gas cooktop",
    strong_vent: "Heavy-duty range hood (vented outside)",
    mudroom: "Mudroom or shoe storage at the entry",
    extra_storage: "Extra storage or pantry space",
  },
  outside: {
    fenced_yard: "Fenced yard",
    screened_porch: "Screened porch",
    covered_patio: "Covered patio or outdoor kitchen",
    privacy: "Private or wooded lot",
    ev_charging: "EV charging",
    side_garage: "Side-entry garage",
  },
} as const;
export type WishKey = keyof (typeof WISHLIST)["inside"] | keyof (typeof WISHLIST)["family"] | keyof (typeof WISHLIST)["outside"];
export const WISH_LABEL: Record<WishKey, string> = { ...WISHLIST.inside, ...WISHLIST.family, ...WISHLIST.outside };

export type WishItem = { key: WishKey; need: "required" | "preferred" };
export type Commute = { place: string; maxMinutes: number | null; mode: "drive" | "transit" | "walk" | "bike" };
export type NewBuild = { timing: "quick" | "to_be_built" | "either"; builderOrCommunity: string; targetDate: string };

/** What the interview records besides filters (shown in the recap and to the agent). */
export type IntakeExtras = { wishlist: WishItem[]; commutes: Commute[]; newBuild: NewBuild | null };

export type IntakeAnswers = {
  areas: string[];
  budgetMin?: number | null;
  budgetMax: number | null;
  bedsMin: number | null;
  bathsMin: number | null;
  timeframe: "asap" | "3_months" | "6_months" | "browsing" | null;
  primaryOnMain: "required" | "preferred" | "no";
  guestOnMain: "required" | "preferred" | "no";
  /** one = single story (ranch) required; two_plus = multi-level; either = no preference. */
  stories?: "one" | "two_plus" | "either";
  stepFree: "required" | "preferred" | "no";
  office: "required" | "preferred" | "no";
  garageMin: number | null;
  /** How firm the garage minimum is (default: must have, as before). */
  garageNeed?: Need;
  /** want = nice to have · avoid = rather not (lowers fit) · never = must not have (excluded). */
  pool: "want" | "avoid" | "never" | "either";
  construction?: Construction;
  /**
   * Building facing as an architectural preference, asked whether or not Vastu is on.
   * Empty = no preference.
   */
  facing?: { values: Cardinal8[]; need: Need };
  vastu: { enabled: boolean; facings: Cardinal8[]; strict: boolean };
  paths?: OpportunityPaths;
  homeTypes?: ("single_family" | "townhouse" | "condo")[];
  sqftMin?: number | null;
  lotMinAcres?: number | null;
  lotNeed?: Need;
  /** none = no HOA at all · max = HOA allowed up to hoaMax · any = no preference. */
  hoa?: "none" | "max" | "any";
  hoaMax?: number | null;
  basement?: "required" | "preferred" | "avoid" | "no";
  fullBathMain?: Need;
  communityPool?: "want" | "either";
  wishlist?: WishItem[];
  commutes?: Commute[];
  newBuild?: NewBuild;
  /** Front-door direction(s), asked only when Vastu is on. */
  entrance?: { values: Cardinal8[]; need: Need };
  /** At least this many bedrooms on the main (entry) level, asked directly. */
  mainBedsMin?: number | null;
  /** Interview sections the buyer skipped (step names). Never filters; the agent can ask later. */
  skipped?: string[];
  /** Questions the buyer marked "Not sure — ask my agent" (labels). Never filters. */
  askAgent?: string[];
};

export const emptyPaths = (): OpportunityPaths => ({ ready: true, renovation: false, custom: false, renovationScope: null });

export const emptyIntake = (): IntakeAnswers => ({
  areas: [],
  budgetMax: null,
  bedsMin: null,
  bathsMin: null,
  timeframe: null,
  primaryOnMain: "no",
  guestOnMain: "no",
  stepFree: "no",
  office: "no",
  garageMin: null,
  garageNeed: "required",
  pool: "either",
  construction: "either",
  facing: { values: [], need: "no" },
  budgetMin: null,
  vastu: { enabled: false, facings: [], strict: false },
  paths: emptyPaths(),
});

export const TIMEFRAME_LABEL = { asap: "As soon as possible", "3_months": "Within 3 months", "6_months": "Within 6 months", browsing: "Just browsing" } as const;

export function intakeToCriteria(a: IntakeAnswers): { criteria: SearchCriteria; recap: string[] } {
  const rules: CriterionRule[] = [];
  const add = (r: Omit<CriterionRule, "id">) => rules.push({ ...r, id: `intake-${r.field}` } as CriterionRule);
  const areas = a.areas.map((x) => x.trim()).filter(Boolean).slice(0, 10);
  if (areas.length) add({ field: "city", mode: "required", test: { kind: "oneOf", values: areas } });
  const lo = a.budgetMin && a.budgetMin > 0 ? Math.round(a.budgetMin) : null;
  const hi = a.budgetMax && a.budgetMax > 0 ? Math.round(a.budgetMax) : null;
  if (lo != null || hi != null) add({ field: "price", mode: "required", test: { kind: "range", ...(lo != null ? { min: lo } : {}), ...(hi != null ? { max: hi } : {}) } });
  if (a.bedsMin && a.bedsMin > 0) add({ field: "beds", mode: "required", test: { kind: "range", min: Math.round(a.bedsMin) } });
  if (a.bathsMin && a.bathsMin > 0) add({ field: "baths", mode: "required", test: { kind: "range", min: a.bathsMin } });
  const ranch = a.stories === "one";
  if (ranch) add({ field: "stories", mode: "required", test: { kind: "range", max: 1 } });
  if (a.stories === "two_plus") add({ field: "stories", mode: "required", test: { kind: "range", min: 2 } });
  // On a one-story home every bedroom is on the main level, so those questions are skipped.
  if (!ranch && a.primaryOnMain !== "no") add({ field: "primaryLevel", mode: a.primaryOnMain, test: { kind: "oneOf", values: ["main"] } });
  {
    // A main-level guest room means 2 main-level bedrooms if the primary is also there, else 1.
    // An explicit "at least N on the main level" answer is a must-have and can raise that.
    const fromGuest = !ranch && a.guestOnMain !== "no" ? (a.primaryOnMain !== "no" ? 2 : 1) : 0;
    const direct = !ranch && a.mainBedsMin && a.mainBedsMin > 0 ? Math.min(6, Math.round(a.mainBedsMin)) : 0;
    if (direct >= fromGuest && direct > 0) add({ field: "bedroomsMain", mode: "required", test: { kind: "range", min: direct } });
    else if (fromGuest > 0) add({ field: "bedroomsMain", mode: a.guestOnMain as "required" | "preferred", test: { kind: "range", min: fromGuest } });
  }
  if (a.stepFree !== "no") add({ field: "stepFreeEntry", mode: a.stepFree, test: { kind: "bool" } });
  if (a.office !== "no") add({ field: "officeMain", mode: a.office, test: { kind: "bool" } });
  if (a.garageMin && a.garageMin > 0 && a.garageNeed !== "no")
    add({ field: "garageSpaces", mode: a.garageNeed === "preferred" ? "preferred" : "required", test: { kind: "range", min: Math.round(a.garageMin) } });
  if (a.pool === "want") add({ field: "privatePool", mode: "preferred", test: { kind: "bool" } });
  if (a.pool === "avoid") add({ field: "privatePool", mode: "avoid", avoidHard: false, test: { kind: "bool" } });
  if (a.pool === "never") add({ field: "privatePool", mode: "avoid", test: { kind: "bool" } });
  if (a.homeTypes && a.homeTypes.length && a.homeTypes.length < 3) add({ field: "homeType", mode: "required", test: { kind: "oneOf", values: a.homeTypes } });
  if (a.sqftMin && a.sqftMin > 0) add({ field: "sqft", mode: "required", test: { kind: "range", min: Math.round(a.sqftMin) } });
  if (a.lotMinAcres && a.lotMinAcres > 0 && a.lotNeed !== "no")
    add({ field: "lotAcres", mode: a.lotNeed === "preferred" ? "preferred" : "required", test: { kind: "range", min: a.lotMinAcres } });
  if (a.hoa === "none") add({ field: "hoaMonthly", mode: "required", test: { kind: "range", max: 0 } });
  if (a.hoa === "max" && a.hoaMax != null && a.hoaMax >= 0) add({ field: "hoaMonthly", mode: "required", test: { kind: "range", max: Math.round(a.hoaMax) } });
  if (a.basement === "required" || a.basement === "preferred") add({ field: "basement", mode: a.basement, test: { kind: "bool" } });
  if (a.basement === "avoid") add({ field: "basement", mode: "avoid", avoidHard: false, test: { kind: "bool" } });
  if (a.fullBathMain && a.fullBathMain !== "no") add({ field: "fullBathMain", mode: a.fullBathMain, test: { kind: "bool" } });
  if (a.communityPool === "want") add({ field: "communityPool", mode: "preferred", test: { kind: "bool" } });
  if (a.vastu.enabled && a.entrance && a.entrance.values.length && a.entrance.need !== "no")
    add({ field: "entrance", mode: a.entrance.need, test: { kind: "oneOf", values: a.entrance.values } });
  switch (a.construction ?? "either") {
    case "new_only": add({ field: "newConstruction", mode: "required", test: { kind: "bool" } }); break;
    case "new_preferred": add({ field: "newConstruction", mode: "preferred", test: { kind: "bool" } }); break;
    case "resale_only": add({ field: "newConstruction", mode: "avoid", test: { kind: "bool" } }); break;
    case "resale_preferred": add({ field: "newConstruction", mode: "avoid", avoidHard: false, test: { kind: "bool" } }); break;
    default: break;
  }
  // Facing: the orientation question (asked with or without Vastu) wins; the older
  // Vastu-only facing answer is used when that's all there is.
  const facing = a.facing && a.facing.values.length && a.facing.need !== "no"
    ? { values: a.facing.values, mode: a.facing.need }
    : a.vastu.enabled && a.vastu.facings.length
      ? { values: a.vastu.facings, mode: a.vastu.strict ? ("required" as const) : ("preferred" as const) }
      : null;
  if (facing) add({ field: "facing", mode: facing.mode, test: { kind: "oneOf", values: facing.values } });

  const criteria: SearchCriteria = { schemaVersion: CRITERIA_SCHEMA_VERSION, vastuEnabled: a.vastu.enabled, rules, activityWindowHours: null };
  const lead = (r: CriterionRule) =>
    r.mode === "required" ? "Must have" : r.mode === "avoid" ? (r.avoidHard === false ? "Rather not" : "Must not have") : "Nice to have";
  const recap = rules.map((r) => `${lead(r)} — ${describeRule(r).replace(/^(Prefer |No: |Rather not: )/, "")}`);
  const p = a.paths;
  if (p) {
    const open = [p.ready && "Ready to move in", p.renovation && "Renovation Potential", p.custom && "Custom Build"].filter(Boolean);
    if (open.length) recap.push(`Open to — ${open.join(", ")} (how homes are grouped; never a substitute for a must-have)`);
    if (p.renovation && p.renovationScope) recap.push(`Largest renovation — ${RENOVATION_SCOPE_LABEL[p.renovationScope]}`);
  }
  if (a.timeframe) recap.push(`Timeline — ${TIMEFRAME_LABEL[a.timeframe]} (noted, not a filter)`);
  const x = intakeExtras(a);
  const must = x.wishlist.filter((w) => w.need === "required").map((w) => WISH_LABEL[w.key]);
  const nice = x.wishlist.filter((w) => w.need === "preferred").map((w) => WISH_LABEL[w.key]);
  if (must.length) recap.push(`Must have, agent to confirm — ${must.join(", ")} (not checked automatically yet)`);
  if (nice.length) recap.push(`Nice to have, agent to confirm — ${nice.join(", ")} (not checked automatically yet)`);
  for (const c of x.commutes)
    recap.push(`Commute — ${c.place}${c.maxMinutes ? `, up to ${c.maxMinutes} min by ${COMMUTE_MODE_LABEL[c.mode]}` : ""} (noted for your agent; travel times aren't verified yet)`);
  if (x.newBuild) {
    const nb = x.newBuild;
    const bits = [NEW_BUILD_TIMING_LABEL[nb.timing], nb.builderOrCommunity && `builder/community: ${nb.builderOrCommunity}`, nb.targetDate && `ready by ${nb.targetDate}`].filter(Boolean);
    recap.push(`New construction — ${bits.join(" · ")} (noted, not a filter)`);
  }
  const ask = (a.askAgent ?? []).filter(Boolean);
  if (ask.length) recap.push(`Ask my agent about — ${ask.join(", ")}`);
  const skipped = (a.skipped ?? []).filter(Boolean);
  if (skipped.length) recap.push(`Skipped for now — ${skipped.join(", ")} (no filters added; your agent can go over these later)`);
  return { criteria, recap };
}

export const COMMUTE_MODE_LABEL: Record<Commute["mode"], string> = { drive: "car", transit: "transit", walk: "walking", bike: "bike" };
export const NEW_BUILD_TIMING_LABEL: Record<NewBuild["timing"], string> = {
  quick: "Quick move-in (already built or nearly done)",
  to_be_built: "To be built (pick a plan and lot)",
  either: "Either quick move-in or to be built",
};

/** The interview answers that aren't filters: cleaned and capped, never invented. */
export function intakeExtras(a: IntakeAnswers): IntakeExtras {
  const seen = new Set<string>();
  const wishlist = (a.wishlist ?? []).filter((w) => w.key in WISH_LABEL && !seen.has(w.key) && seen.add(w.key)).slice(0, 20);
  const commutes = (a.commutes ?? [])
    .map((c) => ({ ...c, place: c.place.trim().slice(0, 120), maxMinutes: c.maxMinutes && c.maxMinutes > 0 ? Math.min(240, Math.round(c.maxMinutes)) : null }))
    .filter((c) => c.place)
    .slice(0, 3);
  const nbAsked = a.construction === "new_only" || a.construction === "new_preferred";
  const newBuild = nbAsked && a.newBuild
    ? { timing: a.newBuild.timing, builderOrCommunity: a.newBuild.builderOrCommunity.trim().slice(0, 120), targetDate: a.newBuild.targetDate.trim().slice(0, 40) }
    : null;
  return { wishlist, commutes, newBuild };
}

/**
 * Pre-fill interview answers from parsed criteria (deterministic parser, never
 * a model). Returns only the answers the text actually stated, plus labels for
 * the recap, so the buyer reviews each step before anything is saved.
 */
export function prefillFromCriteria(c: import("./criteria").SearchCriteria): { patch: Partial<IntakeAnswers>; filled: string[] } {
  const patch: Partial<IntakeAnswers> = {};
  const filled: string[] = [];
  const need = (m: string): Need => (m === "required" ? "required" : m === "preferred" ? "preferred" : "no");
  for (const r of c.rules) {
    const t = r.test as { kind: string; min?: number; max?: number; values?: string[] };
    switch (r.field) {
      case "price":
        if (t.max != null) { patch.budgetMax = t.max; filled.push(`Max price $${t.max.toLocaleString("en-US")}`); }
        if (t.min != null) { patch.budgetMin = t.min; filled.push(`Min price $${t.min.toLocaleString("en-US")}`); }
        break;
      case "city":
        if (t.values?.length) { patch.areas = t.values; filled.push(`Areas: ${t.values.join(" or ")}`); }
        break;
      case "beds":
        if (t.min != null) { patch.bedsMin = t.min; filled.push(`${t.min}+ bedrooms`); }
        break;
      case "baths":
        if (t.min != null) { patch.bathsMin = t.min; filled.push(`${t.min}+ bathrooms`); }
        break;
      case "garageSpaces":
        if (t.min != null) { patch.garageMin = t.min; patch.garageNeed = need(r.mode); filled.push(`${t.min}+ car garage (${r.mode === "required" ? "must have" : "nice to have"})`); }
        break;
      case "privatePool":
        patch.pool = r.mode === "avoid" ? "never" : r.mode === "preferred" ? "want" : "either";
        filled.push(r.mode === "avoid" ? "No private pool" : "Pool wanted");
        break;
      case "facing":
        if (t.values?.length) { patch.facing = { values: t.values as Cardinal8[], need: need(r.mode) }; filled.push(`Facing ${t.values.join(" or ")} (${r.mode === "required" ? "must have" : "preferred"})`); }
        break;
      case "primaryLevel":
        if (t.values?.includes("main")) { patch.primaryOnMain = need(r.mode) === "no" ? "no" : (need(r.mode) as "required" | "preferred"); filled.push("Primary bedroom on the main level"); }
        break;
      case "bedroomsMain":
        if (t.min != null) { patch.mainBedsMin = t.min; filled.push(`${t.min}+ bedrooms on the main level`); }
        break;
      case "stepFreeEntry":
        patch.stepFree = need(r.mode) === "no" ? "no" : (need(r.mode) as "required" | "preferred"); filled.push("Step-free entrance");
        break;
      case "officeMain":
        patch.office = need(r.mode) === "no" ? "no" : (need(r.mode) as "required" | "preferred"); filled.push("Office");
        break;
      case "stories":
        if (t.max === 1) { patch.stories = "one"; filled.push("Single story"); }
        break;
      case "hoaMonthly":
        if (t.max === 0) { patch.hoa = "none"; filled.push("No HOA"); }
        break;
      case "newConstruction":
        patch.construction = r.mode === "required" ? "new_only" : "new_preferred"; filled.push("New construction");
        break;
      case "sqft":
        if (t.min != null) { patch.sqftMin = t.min; filled.push(`${t.min.toLocaleString("en-US")}+ sq ft`); }
        break;
    }
  }
  return { patch, filled };
}
