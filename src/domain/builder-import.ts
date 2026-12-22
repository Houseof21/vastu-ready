/**
 * Builder inventory import (builder partner portal). Builders supply three CSVs —
 * plans, lots and lot×plan compatibility — exactly as they have them; every row is
 * validated and anything invalid is reported, never guessed. Facing for a plan on a
 * lot comes only from a compatibility row where the builder confirms buildability.
 */
import type { Cardinal8 } from "./types";
import { CARDINALS } from "./types";
import type { PrimaryLevel } from "./evidence";
import type { BuilderLot, BuilderPlan, Compatibility, Inventory } from "./builder";

export type ImportIssue = { file: "plans" | "lots" | "compat"; row: number; message: string };
export type ImportResult = { inventory: Inventory; issues: ImportIssue[]; counts: { plans: number; lots: number; compat: number } };

export const CSV_TEMPLATES = {
  plans: "plan_id,builder,name,base_price,beds,baths,sqft,stories,primary_level,bedrooms_main,garage_spaces\nPL-1,Your Builder,Aspen,615000,4,3,2850,2,main,2,2\n",
  lots: "lot_id,community,city,lot_number,premium,status,frontage\nLT-12,Willow Bend,Apex,12,25000,available,E\n",
  compat: "lot_id,plan_id,buildable,installed_facing\nLT-12,PL-1,confirmed,E\n",
} as const;

/** RFC-4180-ish parser: quoted fields, escaped quotes, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  const t = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

function table(text: string): { header: string[]; rows: Record<string, string>[] } {
  const all = parseCsv(text);
  if (!all.length) return { header: [], rows: [] };
  const header = all[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  return { header, rows: all.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()]))) };
}

const MAX_ROWS = 2000;
const str = (v: string, max = 120) => (v && v.length <= max ? v : null);
function num(v: string, { min = 0, max = Number.MAX_SAFE_INTEGER, int = false } = {}): number | null {
  if (v === "") return null;
  const n = Number(v.replace(/[$,]/g, ""));
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) return NaN;
  return n;
}
const dir = (v: string): Cardinal8 | null | undefined => (v === "" ? null : (CARDINALS as string[]).includes(v.toUpperCase()) ? (v.toUpperCase() as Cardinal8) : undefined);

function need(file: ImportIssue["file"], header: string[], cols: string[], issues: ImportIssue[]): boolean {
  const missing = cols.filter((c) => !header.includes(c));
  if (missing.length) issues.push({ file, row: 1, message: `Missing column(s): ${missing.join(", ")}` });
  return !missing.length;
}

export function importBuilderCsv(files: { plans: string; lots: string; compat: string }, now: number, sourceLabel: string): ImportResult {
  const issues: ImportIssue[] = [];
  const plans: BuilderPlan[] = [];
  const lots: BuilderLot[] = [];
  const compat: Compatibility[] = [];

  const P = table(files.plans);
  if (need("plans", P.header, ["plan_id", "builder", "name", "base_price", "beds", "baths", "sqft", "stories"], issues)) {
    P.rows.slice(0, MAX_ROWS).forEach((r, i) => {
      const row = i + 2;
      const bad = (m: string) => issues.push({ file: "plans", row, message: m });
      const id = str(r.plan_id, 60), builder = str(r.builder), name = str(r.name);
      const basePrice = num(r.base_price, { min: 1, max: 50_000_000 }), beds = num(r.beds, { max: 30, int: true }), baths = num(r.baths, { max: 30 }), sqft = num(r.sqft, { min: 100, max: 50_000, int: true }), stories = num(r.stories, { min: 1, max: 6, int: true });
      const bm = num(r.bedrooms_main ?? "", { max: 30, int: true }), gs = num(r.garage_spaces ?? "", { max: 20, int: true });
      const pl = (r.primary_level ?? "").toLowerCase();
      if (!id || !builder || !name) return bad("plan_id, builder and name are required (max 60/120 characters)");
      if ([basePrice, beds, baths, sqft, stories].some((v) => v == null || Number.isNaN(v))) return bad("base_price, beds, baths, sqft and stories must be valid numbers");
      if (Number.isNaN(bm) || Number.isNaN(gs)) return bad("bedrooms_main and garage_spaces must be whole numbers if given");
      if (pl && !["main", "upper", "lower"].includes(pl)) return bad("primary_level must be main, upper, lower or blank");
      if (plans.some((p) => p.id === id)) return bad(`Duplicate plan_id ${id}`);
      plans.push({ id, builder, name, basePrice: basePrice!, beds: beds!, baths: baths!, sqft: sqft!, stories: stories!, primaryLevel: (pl || null) as PrimaryLevel | null, bedroomsMain: bm, garageSpaces: gs ?? 0 });
    });
    if (P.rows.length > MAX_ROWS) issues.push({ file: "plans", row: MAX_ROWS + 2, message: `Only the first ${MAX_ROWS} rows were read` });
  }

  const L = table(files.lots);
  if (need("lots", L.header, ["lot_id", "community", "city", "lot_number", "status"], issues)) {
    L.rows.slice(0, MAX_ROWS).forEach((r, i) => {
      const row = i + 2;
      const bad = (m: string) => issues.push({ file: "lots", row, message: m });
      const id = str(r.lot_id, 60), community = str(r.community), city = str(r.city, 80), lotNumber = str(r.lot_number, 30);
      const premium = num(r.premium ?? "", { max: 10_000_000 });
      const status = r.status.toLowerCase();
      const frontage = dir(r.frontage ?? "");
      if (!id || !community || !city || !lotNumber) return bad("lot_id, community, city and lot_number are required");
      if (Number.isNaN(premium)) return bad("premium must be a number");
      if (!["available", "reserved", "sold"].includes(status)) return bad("status must be available, reserved or sold");
      if (frontage === undefined) return bad("frontage must be N, NE, E, SE, S, SW, W, NW or blank");
      if (lots.some((l) => l.id === id)) return bad(`Duplicate lot_id ${id}`);
      lots.push({ id, community, city, lotNumber, premium: premium ?? 0, status: status as BuilderLot["status"], frontage });
    });
  }

  const C = table(files.compat);
  if (files.compat.trim() && need("compat", C.header, ["lot_id", "plan_id", "buildable"], issues)) {
    C.rows.slice(0, MAX_ROWS * 4).forEach((r, i) => {
      const row = i + 2;
      const bad = (m: string) => issues.push({ file: "compat", row, message: m });
      const b = r.buildable.toLowerCase();
      const f = dir(r.installed_facing ?? "");
      if (!lots.some((l) => l.id === r.lot_id)) return bad(`Unknown lot_id ${r.lot_id || "(blank)"}`);
      if (!plans.some((p) => p.id === r.plan_id)) return bad(`Unknown plan_id ${r.plan_id || "(blank)"}`);
      if (!["confirmed", "not_buildable", "unknown"].includes(b)) return bad("buildable must be confirmed, not_buildable or unknown");
      if (f === undefined) return bad("installed_facing must be a compass direction or blank");
      if (f && b !== "confirmed") return bad("installed_facing can only be given when buildable is confirmed");
      if (compat.some((c) => c.lotId === r.lot_id && c.planId === r.plan_id)) return bad("Duplicate lot/plan pair");
      compat.push({ lotId: r.lot_id, planId: r.plan_id, buildable: b as Compatibility["buildable"], installedFacing: b === "confirmed" ? f : null });
    });
  }

  return {
    inventory: { plans, lots, compat, asOf: now, source: sourceLabel, demo: false },
    issues,
    counts: { plans: plans.length, lots: lots.length, compat: compat.length },
  };
}
