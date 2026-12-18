import type { Cardinal8 } from "./types";
import type { Property } from "./property";
import { propertyEvidence, resolveEvidence, type Evidence, type EvidenceMap, type FieldKey } from "./evidence";
import type { SearchCriteria } from "./criteria";
import { FIELD_BY_KEY } from "./criteria";
import { evaluateMatch } from "./match";

/**
 * Verification: agents (or buyers) record evidence for a property attribute with
 * provenance. Entries are APPEND-ONLY (an audit trail); the newest entry per
 * attribute + source participates in evidence resolution. Manual confirmation
 * outranks MLS/inference; a listing-agent answer is REPORTED (same tier as MLS),
 * so if it disagrees with the MLS the attribute becomes `conflicting` — never a
 * silent overwrite.
 */

export type VerificationMethod =
  | "site_visit"
  | "floor_plan"
  | "listing_agent"
  | "orientation_studio"
  | "documents"
  | "other";

export const METHOD_LABEL: Record<VerificationMethod, string> = {
  site_visit: "Verified in person",
  floor_plan: "Read from the floor plan",
  listing_agent: "Listing agent answered",
  orientation_studio: "Confirmed in Orientation Studio",
  documents: "From documents",
  other: "Other",
};

export type VerificationEntry = {
  id: string;
  propertyId: string;
  field: FieldKey;
  value: string | number | boolean;
  method: VerificationMethod;
  /** Who recorded it (display name / role) — for the audit trail. */
  by: string;
  at: number;
  note?: string;
};

/** How an entry becomes evidence: listing-agent answers are reported, the rest confirmed. */
export function entryToEvidence(e: VerificationEntry): Evidence<unknown> {
  const listing = e.method === "listing_agent";
  return {
    value: e.value,
    state: listing ? "reported" : "confirmed",
    source: listing ? "listing_agent" : "agent",
    observedAt: e.at,
    note: `${METHOD_LABEL[e.method]} · ${e.by}${e.note ? ` · ${e.note}` : ""}`,
  };
}

/** Latest entry per (field, source) for a property. */
function latestEntries(log: VerificationEntry[], propertyId: string): VerificationEntry[] {
  const latest = new Map<string, VerificationEntry>();
  for (const e of log) {
    if (e.propertyId !== propertyId) continue;
    const k = `${e.field}|${e.method === "listing_agent" ? "la" : "agent"}`;
    const cur = latest.get(k);
    if (!cur || e.at > cur.at || (e.at === cur.at && e.id > cur.id)) latest.set(k, e);
  }
  return [...latest.values()];
}

/** Property evidence with verification entries merged by precedence. */
export function verifiedEvidence(p: Property, log: VerificationEntry[]): EvidenceMap {
  const base = propertyEvidence(p);
  const entries = latestEntries(log, p.id);
  if (!entries.length) return base;
  const out = { ...base } as Record<FieldKey, Evidence<unknown>>;
  const byField = new Map<FieldKey, VerificationEntry[]>();
  for (const e of entries) byField.set(e.field, [...(byField.get(e.field) ?? []), e]);
  for (const [field, es] of byField) {
    out[field] = resolveEvidence([out[field], ...es.map(entryToEvidence)]);
  }
  return out as EvidenceMap;
}

export function auditTrail(log: VerificationEntry[], propertyId: string, field?: FieldKey): VerificationEntry[] {
  return log.filter((e) => e.propertyId === propertyId && (!field || e.field === field)).sort((a, b) => b.at - a.at);
}

/** Validate a value against the field's type before recording (no free-form junk). */
export function validateVerificationValue(field: FieldKey, raw: unknown): { ok: true; value: string | number | boolean } | { ok: false; error: string } {
  const def = FIELD_BY_KEY[field];
  if (!def) return { ok: false, error: "Unknown attribute." };
  if (def.kind === "bool") {
    if (raw === true || raw === "true" || raw === "yes") return { ok: true, value: true };
    if (raw === false || raw === "false" || raw === "no") return { ok: true, value: false };
    return { ok: false, error: "Choose yes or no." };
  }
  if (def.kind === "number") {
    const n = Number(raw);
    if (raw === "" || raw == null || !Number.isFinite(n) || n < 0) return { ok: false, error: "Enter a non-negative number." };
    if (def.integer && !Number.isInteger(n)) return { ok: false, error: "Enter a whole number." };
    return { ok: true, value: n };
  }
  const s = String(raw ?? "").trim();
  if (!s) return { ok: false, error: "Enter a value." };
  if (def.options && !def.options.some((o) => o.value === s)) return { ok: false, error: "Choose one of the listed values." };
  return { ok: true, value: s.slice(0, 120) as string | Cardinal8 };
}

// ---- Verification queue --------------------------------------------------------

export type QueueProfile = { profileId: string; clientName: string; criteria: SearchCriteria };

export type VerificationTask = {
  propertyId: string;
  field: FieldKey;
  label: string;
  state: Evidence<unknown>["state"];
  currentValue: unknown;
  conflicts: Evidence<unknown>["conflicts"];
  /** Clients whose potential match waits on this attribute. */
  clients: string[];
  /** Unresolved required attributes left on this property (fewer = closer to qualifying). */
  remainingOnProperty: number;
  /** Last verification is older than the freshness window. */
  stale: boolean;
};

/**
 * Prioritized queue: attributes blocking the most POTENTIAL client matches first,
 * then properties closest to qualifying (fewest unresolved), then stable ids.
 * Only profiles the caller is authorized for are passed in.
 */
export function buildVerificationQueue(
  props: Property[],
  profiles: QueueProfile[],
  log: VerificationEntry[],
  ctx: { now: number; staleAfterMs?: number; listedAtById?: Record<string, number | null> },
): VerificationTask[] {
  const staleAfter = ctx.staleAfterMs ?? 180 * 86_400_000;
  const tasks = new Map<string, VerificationTask>();
  for (const p of props) {
    const ev = verifiedEvidence(p, log);
    const perProp = new Map<FieldKey, Set<string>>();
    for (const prof of profiles) {
      const m = evaluateMatch(prof.criteria, ev, { now: ctx.now, listedAt: ctx.listedAtById?.[p.id] ?? null });
      if (m.bucket !== "potential") continue;
      for (const u of m.unresolved) {
        if (u.ruleId === "activity-window") continue;
        perProp.set(u.field, (perProp.get(u.field) ?? new Set()).add(prof.clientName));
      }
    }
    for (const [field, clients] of perProp) {
      const e = ev[field] as Evidence<unknown>;
      const last = auditTrail(log, p.id, field)[0];
      tasks.set(`${p.id}|${field}`, {
        propertyId: p.id,
        field,
        label: FIELD_BY_KEY[field]?.label ?? field,
        state: e.state,
        currentValue: e.value,
        conflicts: e.conflicts,
        clients: [...clients].sort(),
        remainingOnProperty: perProp.size,
        stale: !!last && ctx.now - last.at > staleAfter,
      });
    }
  }
  return [...tasks.values()].sort(
    (a, b) =>
      b.clients.length - a.clients.length ||
      a.remainingOnProperty - b.remainingOnProperty ||
      a.propertyId.localeCompare(b.propertyId) ||
      a.field.localeCompare(b.field),
  );
}

// ---- Listing-agent questions -----------------------------------------------------

const QUESTION: Partial<Record<FieldKey, string>> = {
  primaryLevel: "Is the primary bedroom on the entry (main) level?",
  bedroomsMain: "How many bedrooms are on the entry (main) level, including the primary if it's there?",
  bedroomsUpper: "How many bedrooms are on the upper level(s)?",
  bedroomsLower: "How many bedrooms are on the lower/basement level?",
  fullBathMain: "Is there a full bathroom (with tub or shower) on the entry level?",
  officeMain: "Is there an office or study on the entry level?",
  stepFreeEntry: "Can the home be entered without any steps (e.g., from the garage or front door)?",
  privatePool: "Does the property have a private pool?",
  communityPool: "Does the community/HOA have a pool?",
  hoaMonthly: "What are the HOA dues, and how often are they billed?",
  garageSpaces: "How many cars does the garage hold?",
  stories: "How many stories does the home have (above grade)?",
  basement: "Does the home have a basement? Is it finished?",
  facing: "Which direction does the front of the house face (the side with the main entrance)?",
  entrance: "Which direction does the main entrance door face when you walk out of it?",
  fullBaths: "How many full bathrooms are there?",
  sqft: "What is the heated living area, and what is the source of that measurement?",
  lotAcres: "What is the lot size?",
  yearBuilt: "What year was the home built?",
};

export function listingAgentQuestions(fields: FieldKey[]): { field: FieldKey; question: string }[] {
  const seen = new Set<FieldKey>();
  return fields
    .filter((f) => (seen.has(f) ? false : (seen.add(f), true)))
    .map((field) => ({ field, question: QUESTION[field] ?? `Can you confirm the ${FIELD_BY_KEY[field]?.label.toLowerCase() ?? field}?` }));
}
