import type { Cardinal8 } from "./types";
import { CARDINALS } from "./types";
import type { FieldKey } from "./evidence";
import type { SavedSearch } from "./search";

/**
 * Dream Home Search criteria — ONE shared, schema-versioned model used by
 * Discover, saved searches, client profiles, Hot Sheet client matches, reverse
 * matching and alerts.
 *
 * Each rule targets a catalog field with a mode:
 *  - required   accepted evidence must satisfy it for a confirmed match
 *  - preferred  adds weighted fit; never excludes
 *  - avoid      hard: confirmed presence excludes · soft: lowers fit only
 *  - (no rule)  = no preference, ignored entirely
 * Multi-value tests are OR (e.g. facing N OR E). Rules on different fields AND.
 * Vastu rules only exist when `vastuEnabled` — a conventional profile carries no
 * Vastu rules and no Vastu scoring at all.
 */

export const CRITERIA_SCHEMA_VERSION = 2 as const;

export type RuleMode = "required" | "preferred" | "avoid";

export type RuleTest =
  | { kind: "range"; min?: number | null; max?: number | null }
  | { kind: "oneOf"; values: string[] }
  | { kind: "bool" };

export type CriterionRule = {
  id: string;
  field: FieldKey;
  mode: RuleMode;
  test: RuleTest;
  /** Preference weight 1..5 (preferred / soft avoid). Default 3. */
  weight?: number;
  /** Avoid rules: hard exclusion (default) or soft dislike. */
  avoidHard?: boolean;
};

export type SearchCriteria = {
  schemaVersion: typeof CRITERIA_SCHEMA_VERSION;
  vastuEnabled: boolean;
  rules: CriterionRule[];
  /** Listing-activity window (hours since listed). null = any time. */
  activityWindowHours: number | null;
};

export type FieldGroup = "essentials" | "layout" | "features" | "location" | "orientation" | "affordability" | "vastu";
export type FieldKind = "number" | "enum" | "bool" | "text";

export type FieldDef = {
  key: FieldKey;
  label: string;
  group: FieldGroup;
  kind: FieldKind;
  unit?: string;
  options?: { value: string; label: string }[];
  /** Integer-only numeric fields. */
  integer?: boolean;
  /** Plain-language help (e.g. how "main level" is defined). */
  help?: string;
};

const LEVEL_OPTIONS = [
  { value: "main", label: "Main / entry level" },
  { value: "upper", label: "Upper level" },
  { value: "lower", label: "Lower / basement level" },
];
const FACING_OPTIONS = CARDINALS.map((c) => ({ value: c, label: c }));

export const FIELD_CATALOG: FieldDef[] = [
  { key: "price", label: "Price", group: "essentials", kind: "number", unit: "$" },
  { key: "beds", label: "Bedrooms (total)", group: "essentials", kind: "number", integer: true },
  { key: "baths", label: "Bathrooms (total)", group: "essentials", kind: "number" },
  { key: "sqft", label: "Living area", group: "essentials", kind: "number", unit: "sq ft", integer: true },
  { key: "homeType", label: "Home type", group: "essentials", kind: "enum", options: [
    { value: "single_family", label: "Single family" },
    { value: "townhouse", label: "Townhouse" },
    { value: "condo", label: "Condo" },
  ] },
  { key: "stories", label: "Stories", group: "layout", kind: "number", integer: true },
  {
    key: "primaryLevel",
    label: "Primary bedroom level",
    group: "layout",
    kind: "enum",
    options: LEVEL_OPTIONS,
    help: "Main = the entry level you walk in on (not necessarily the lowest floor).",
  },
  {
    key: "bedroomsMain",
    label: "Bedrooms on main level",
    group: "layout",
    kind: "number",
    integer: true,
    help: "Counts every bedroom on the entry level — a main-level primary counts as one of them.",
  },
  { key: "bedroomsUpper", label: "Bedrooms on upper level(s)", group: "layout", kind: "number", integer: true },
  { key: "bedroomsLower", label: "Bedrooms on lower level", group: "layout", kind: "number", integer: true },
  { key: "fullBaths", label: "Full bathrooms", group: "layout", kind: "number", integer: true },
  { key: "fullBathMain", label: "Full bath on main level", group: "layout", kind: "bool" },
  { key: "officeMain", label: "Office / study on main level", group: "layout", kind: "bool" },
  { key: "basement", label: "Basement", group: "layout", kind: "bool" },
  { key: "stepFreeEntry", label: "Step-free entrance", group: "layout", kind: "bool" },
  { key: "garageSpaces", label: "Garage spaces", group: "features", kind: "number", integer: true },
  { key: "privatePool", label: "Private pool", group: "features", kind: "bool" },
  { key: "communityPool", label: "Community pool", group: "features", kind: "bool" },
  { key: "lotAcres", label: "Lot size", group: "features", kind: "number", unit: "acres" },
  { key: "yearBuilt", label: "Year built", group: "features", kind: "number", integer: true },
  { key: "newConstruction", label: "New construction", group: "features", kind: "bool" },
  { key: "city", label: "City", group: "location", kind: "text" },
  { key: "zip", label: "ZIP code", group: "location", kind: "text" },
  { key: "area", label: "Neighborhood / subdivision", group: "location", kind: "text" },
  {
    key: "driveMinutes",
    label: "Drive time to your destination",
    group: "location",
    kind: "number",
    unit: "min",
    help: "Without a routing service this is a labeled straight-line estimate and can't confirm a required limit.",
  },
  { key: "hoaMonthly", label: "HOA dues", group: "affordability", kind: "number", unit: "$/mo" },
  {
    key: "facing",
    label: "Home facing",
    // Orientation is an architectural criterion in its own right: it applies with or
    // without the optional Vastu tools (the "vastu" group is for Vastu-only rules).
    group: "orientation",
    kind: "enum",
    options: FACING_OPTIONS,
    help: "The direction the house faces. Road direction alone is not proof of facing.",
  },
  { key: "entrance", label: "Main door direction", group: "orientation", kind: "enum", options: FACING_OPTIONS },
];

export const FIELD_BY_KEY = Object.fromEntries(FIELD_CATALOG.map((f) => [f.key, f])) as Record<FieldKey, FieldDef>;

export const GROUP_LABEL: Record<FieldGroup, string> = {
  essentials: "Essentials",
  layout: "Layout & floors",
  features: "House & lot",
  location: "Location",
  affordability: "Affordability",
  orientation: "Orientation",
  vastu: "Vastu (optional)",
};

export function emptyCriteria(): SearchCriteria {
  return { schemaVersion: CRITERIA_SCHEMA_VERSION, vastuEnabled: false, rules: [], activityWindowHours: null };
}

let seq = 0;
export function ruleId(field: FieldKey): string {
  seq = (seq + 1) % 1_000_000;
  return `${field}-${Date.now().toString(36)}-${seq}`;
}

/** Rules that actually apply (Vastu rules vanish when Vastu is off). */
export function activeRules(c: SearchCriteria): CriterionRule[] {
  return c.rules.filter((r) => c.vastuEnabled || FIELD_BY_KEY[r.field]?.group !== "vastu");
}

// ---- Validation ----------------------------------------------------------------

export type CriteriaIssue = { level: "error" | "warning"; message: string; ruleIds: string[] };

function rangeOf(c: SearchCriteria, field: FieldKey, mode: RuleMode = "required") {
  const r = activeRules(c).find((x) => x.field === field && x.mode === mode && x.test.kind === "range");
  return r && r.test.kind === "range" ? { rule: r, min: r.test.min ?? null, max: r.test.max ?? null } : null;
}

/**
 * Detect contradictory / unsatisfiable / ambiguous rules BEFORE saving.
 * Errors block saving; warnings are explained but allowed.
 */
export function validateCriteria(c: SearchCriteria): CriteriaIssue[] {
  const issues: CriteriaIssue[] = [];
  const rules = activeRules(c);
  const known = new Set(FIELD_CATALOG.map((f) => f.key));

  for (const r of rules) {
    if (!known.has(r.field)) {
      issues.push({ level: "error", message: `Unsupported criterion "${String(r.field)}".`, ruleIds: [r.id] });
      continue;
    }
    const def = FIELD_BY_KEY[r.field];
    if (r.test.kind === "range") {
      const { min, max } = r.test;
      if (min == null && max == null) issues.push({ level: "error", message: `${def.label}: set a minimum or maximum.`, ruleIds: [r.id] });
      if ((min != null && !Number.isFinite(min)) || (max != null && !Number.isFinite(max)) || (min ?? 0) < 0 || (max ?? 0) < 0)
        issues.push({ level: "error", message: `${def.label}: values must be non-negative numbers.`, ruleIds: [r.id] });
      if (min != null && max != null && min > max)
        issues.push({ level: "error", message: `${def.label}: minimum is above maximum.`, ruleIds: [r.id] });
      if (def.kind !== "number") issues.push({ level: "error", message: `${def.label} isn't a numeric field.`, ruleIds: [r.id] });
    } else if (r.test.kind === "oneOf") {
      if (!r.test.values.length) issues.push({ level: "error", message: `${def.label}: choose at least one value.`, ruleIds: [r.id] });
      if (def.options) {
        const allowed = new Set(def.options.map((o) => o.value));
        const bad = r.test.values.filter((v) => !allowed.has(v));
        if (bad.length) issues.push({ level: "error", message: `${def.label}: invalid value ${bad.join(", ")}.`, ruleIds: [r.id] });
      }
    } else if (def.kind !== "bool") {
      issues.push({ level: "error", message: `${def.label} isn't a yes/no field.`, ruleIds: [r.id] });
    }
  }

  // Same field both required and hard-avoided with overlapping tests.
  for (const req of rules.filter((r) => r.mode === "required")) {
    const clash = rules.find(
      (a) => a.mode === "avoid" && a.avoidHard !== false && a.field === req.field && JSON.stringify(a.test) === JSON.stringify(req.test),
    );
    if (clash)
      issues.push({ level: "error", message: `${FIELD_BY_KEY[req.field].label} is both required and excluded.`, ruleIds: [req.id, clash.id] });
  }
  // Duplicate required rules on one field.
  const reqCount = new Map<string, string[]>();
  for (const r of rules.filter((x) => x.mode === "required")) reqCount.set(r.field, [...(reqCount.get(r.field) ?? []), r.id]);
  for (const [f, ids] of reqCount) if (ids.length > 1)
    issues.push({ level: "warning", message: `${FIELD_BY_KEY[f as FieldKey].label} has ${ids.length} required rules; all must pass.`, ruleIds: ids });

  // Level counts vs total bedrooms.
  const beds = rangeOf(c, "beds");
  const levelMins = (["bedroomsMain", "bedroomsUpper", "bedroomsLower"] as FieldKey[])
    .map((f) => rangeOf(c, f))
    .filter((x): x is NonNullable<typeof x> => x != null);
  const levelSum = levelMins.reduce((s, x) => s + (x.min ?? 0), 0);
  if (beds?.max != null && levelSum > beds.max)
    issues.push({
      level: "error",
      message: `Bedrooms by level add up to ${levelSum}, more than the ${beds.max} total allowed.`,
      ruleIds: [beds.rule.id, ...levelMins.map((x) => x.rule.id)],
    });

  // Primary on main implies ≥1 main-level bedroom; a max of 0 contradicts it.
  const prim = rules.find((r) => r.field === "primaryLevel" && r.mode === "required" && r.test.kind === "oneOf");
  const mainBeds = rangeOf(c, "bedroomsMain");
  if (prim && prim.test.kind === "oneOf" && prim.test.values.length === 1 && prim.test.values[0] === "main" && mainBeds?.max === 0)
    issues.push({ level: "error", message: "Primary on main needs at least one main-level bedroom.", ruleIds: [prim.id, mainBeds.rule.id] });

  // Approximate-only fields as Required: allowed, but results stay "potential".
  const drive = rules.find((r) => r.field === "driveMinutes" && r.mode === "required");
  if (drive)
    issues.push({
      level: "warning",
      message: "Drive time is an estimate unless a routing service is connected, so matches stay ‘needs verification’.",
      ruleIds: [drive.id],
    });
  if (c.activityWindowHours != null && (!Number.isFinite(c.activityWindowHours) || c.activityWindowHours <= 0))
    issues.push({ level: "error", message: "Listing window must be a positive number of hours.", ruleIds: [] });
  return issues;
}

export const canSave = (c: SearchCriteria) => !validateCriteria(c).some((i) => i.level === "error");

// ---- Human-readable chips ---------------------------------------------------------

const money = (n: number) => (n >= 1000 ? `$${Math.round(n / 1000)}k` : `$${n}`);

export function describeRule(r: CriterionRule): string {
  const def = FIELD_BY_KEY[r.field];
  const label = def?.label ?? r.field;
  let body: string;
  if (r.test.kind === "range") {
    const fmt = (n: number) => (def?.unit === "$" ? money(n) : `${n}${def?.unit && def.unit !== "$" ? ` ${def.unit}` : ""}`);
    const { min, max } = r.test;
    body =
      min != null && max != null
        ? min === max
          ? `${label}: exactly ${fmt(min)}`
          : `${label}: ${fmt(min)}–${fmt(max)}`
        : min != null
          ? `${label}: ${fmt(min)}+`
          : `${label}: ≤ ${fmt(max!)}`;
  } else if (r.test.kind === "oneOf") {
    const names = r.test.values.map((v) => def?.options?.find((o) => o.value === v)?.label ?? v);
    body = `${label}: ${names.join(" or ")}`;
  } else {
    body = label;
  }
  if (r.mode === "avoid") return `${r.avoidHard === false ? "Rather not" : "No"}: ${body}`;
  if (r.mode === "preferred") return `Prefer ${body}`;
  return body;
}

// ---- Legacy migration -------------------------------------------------------------

/**
 * Convert a legacy saved search to v2 WITHOUT weakening anything: every legacy
 * hard requirement becomes a Required rule; facing keeps its required/preferred
 * mode; legacy flexible preferences become Preferred rules.
 */
export function criteriaFromLegacy(s: SavedSearch): SearchCriteria {
  const h = s.hard;
  const rules: CriterionRule[] = [];
  const add = (field: FieldKey, mode: RuleMode, test: RuleTest) => rules.push({ id: `${s.id}-${field}-${mode}`, field, mode, test });
  if (h.maxBudget != null) add("price", "required", { kind: "range", max: h.maxBudget });
  if (h.minBeds != null) add("beds", "required", { kind: "range", min: h.minBeds });
  if (h.minBaths != null) add("baths", "required", { kind: "range", min: h.minBaths });
  if (h.minSqft != null) add("sqft", "required", { kind: "range", min: h.minSqft });
  if (h.minLotAcres != null) add("lotAcres", "required", { kind: "range", min: h.minLotAcres });
  if (h.maxDriveMinutes != null) add("driveMinutes", "required", { kind: "range", max: h.maxDriveMinutes });
  if (h.acceptableFacings.length)
    add("facing", s.facingMode === "preferred" ? "preferred" : "required", { kind: "oneOf", values: [...h.acceptableFacings] as Cardinal8[] });
  if (s.flexible.preferredAreas.length) add("area", "preferred", { kind: "oneOf", values: [...s.flexible.preferredAreas] });
  return {
    schemaVersion: CRITERIA_SCHEMA_VERSION,
    vastuEnabled: h.acceptableFacings.length > 0,
    rules,
    activityWindowHours: null,
  };
}

/** The effective v2 criteria for any saved search (stored v2, else migrated). */
export function criteriaOf(s: SavedSearch): SearchCriteria {
  return s.criteria && s.criteria.schemaVersion === CRITERIA_SCHEMA_VERSION ? s.criteria : criteriaFromLegacy(s);
}

/** Sanitize untrusted criteria (from storage, URL or a parser): drop unknown fields/modes. */
export function sanitizeCriteria(raw: unknown): SearchCriteria {
  const out = emptyCriteria();
  if (!raw || typeof raw !== "object") return out;
  const o = raw as Record<string, unknown>;
  out.vastuEnabled = o.vastuEnabled === true;
  const win = Number(o.activityWindowHours);
  out.activityWindowHours = Number.isFinite(win) && win > 0 ? Math.min(win, 24 * 365) : null;
  const modes = new Set(["required", "preferred", "avoid"]);
  for (const r of Array.isArray(o.rules) ? o.rules.slice(0, 60) : []) {
    if (!r || typeof r !== "object") continue;
    const x = r as Record<string, unknown>;
    const def = FIELD_BY_KEY[x.field as FieldKey];
    if (!def || !modes.has(x.mode as string)) continue;
    const t = x.test as Record<string, unknown> | undefined;
    let test: RuleTest | null = null;
    if (t?.kind === "range" && def.kind === "number") {
      const n = (v: unknown) => (v == null || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : NaN);
      const min = n(t.min);
      const max = n(t.max);
      if (Number.isNaN(min) || Number.isNaN(max)) continue;
      test = { kind: "range", min, max };
    } else if (t?.kind === "oneOf" && Array.isArray(t.values)) {
      const vals = t.values.filter((v): v is string => typeof v === "string").map((v) => v.slice(0, 80)).slice(0, 30);
      const allowed = def.options ? new Set(def.options.map((op) => op.value)) : null;
      test = { kind: "oneOf", values: allowed ? vals.filter((v) => allowed.has(v)) : vals };
    } else if (t?.kind === "bool" && def.kind === "bool") {
      test = { kind: "bool" };
    }
    if (!test) continue;
    const weight = Number(x.weight);
    out.rules.push({
      id: typeof x.id === "string" ? x.id.slice(0, 80) : ruleId(def.key),
      field: def.key,
      mode: x.mode as RuleMode,
      test,
      ...(Number.isFinite(weight) ? { weight: Math.min(5, Math.max(1, Math.round(weight))) } : {}),
      ...(x.avoidHard === false ? { avoidHard: false } : {}),
    });
  }
  return out;
}

/** Short summary for cards ("Price: ≤ $850k · Bedrooms (total): 4+ · …"). */
export function describeCriteria(c: SearchCriteria, max = 5): string {
  const parts = activeRules(c).map(describeRule);
  if (c.activityWindowHours) parts.push(`Listed in last ${c.activityWindowHours}h`);
  if (!parts.length) return "Any home";
  return parts.length > max ? `${parts.slice(0, max).join(" · ")} · +${parts.length - max} more` : parts.join(" · ");
}
