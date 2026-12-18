import type { ActivityEvent, ListingRecord } from "./activity";
import { withListingFacts, type EvidenceMap } from "./evidence";
import type { SearchCriteria } from "./criteria";
import { activeRules } from "./criteria";
import { evaluateMatch, type MatchBucket } from "./match";

/**
 * Opportunity Radar — actionable, client-specific events derived ONLY from
 * observed activity and the shared matching engine. One opportunity per identity
 * (deterministic ids), so re-running never duplicates. No predictions: a long
 * time on market is shown as a fact, not as "leverage".
 */

export type OpportunityType =
  | "new_qualifying"
  | "new_potential"
  | "price_into_budget"
  | "back_on_market_match"
  | "upgraded_to_confirmed"
  | "long_on_market_match";

export type Opportunity = {
  id: string;
  type: OpportunityType;
  listingKey: string;
  propertyId: string;
  profileId: string;
  clientName: string;
  at: number;
  atSource: "source" | "observed";
  why: string;
  nextAction: string;
  bucket: MatchBucket;
};

export type RadarProfile = { profileId: string; clientName: string; criteria: SearchCriteria };

export const OPPORTUNITY_LABEL: Record<OpportunityType, string> = {
  new_qualifying: "New listing qualifies",
  new_potential: "New potential match",
  price_into_budget: "Price now within budget",
  back_on_market_match: "Back on market",
  upgraded_to_confirmed: "Now a confirmed match",
  long_on_market_match: "Long time on market",
};

function budgetMax(c: SearchCriteria): number | null {
  const r = activeRules(c).find((x) => x.field === "price" && x.mode === "required" && x.test.kind === "range");
  return r && r.test.kind === "range" ? (r.test.max ?? null) : null;
}

export function buildOpportunities(input: {
  records: ListingRecord[];
  events: ActivityEvent[];
  evidenceFor: (propertyId: string) => EvidenceMap | null;
  profiles: RadarProfile[];
  now: number;
  /** Previous bucket per `${profileId}|${propertyId}` (for potential → confirmed). */
  snapshot: Record<string, MatchBucket>;
  windowMs?: number;
  longDomDays?: number;
}): { opportunities: Opportunity[]; snapshot: Record<string, MatchBucket> } {
  const win = input.windowMs ?? 7 * 86_400_000;
  const longDom = (input.longDomDays ?? 60) * 86_400_000;
  const recs = new Map(input.records.map((r) => [r.key, r]));
  const out = new Map<string, Opportunity>();
  const snapshot: Record<string, MatchBucket> = { ...input.snapshot };
  const add = (o: Opportunity) => {
    if (!out.has(o.id)) out.set(o.id, o);
  };

  for (const r of recs.values()) {
    if (!r.propertyId) continue;
    const baseEv = input.evidenceFor(r.propertyId);
    if (!baseEv) continue;
    const ev = withListingFacts(baseEv, r);
    const recent = input.events.filter((e) => e.listingKey === r.key && input.now - e.at <= win);
    for (const prof of input.profiles) {
      const m = evaluateMatch(prof.criteria, ev, { now: input.now, listedAt: r.listedAt.value });
      const snapKey = `${prof.profileId}|${r.propertyId}`;
      const prev = input.snapshot[snapKey];
      snapshot[snapKey] = m.bucket;
      if (m.bucket === "fail") continue;
      const base = { listingKey: r.key, propertyId: r.propertyId, profileId: prof.profileId, clientName: prof.clientName, bucket: m.bucket };
      const verify = m.unresolved.map((u) => u.label.split(":")[0]).slice(0, 3).join(", ");

      for (const e of recent) {
        if (e.type === "new_listing") {
          add({
            ...base,
            id: `${m.bucket === "confirmed" ? "new_qualifying" : "new_potential"}:${prof.profileId}:${e.id}`,
            type: m.bucket === "confirmed" ? "new_qualifying" : "new_potential",
            at: e.at,
            atSource: e.atSource,
            why: m.bucket === "confirmed" ? `Meets every must-have for ${prof.clientName}.` : `Could fit ${prof.clientName}; needs: ${verify}.`,
            nextAction: m.bucket === "confirmed" ? "Share with the client" : "Verify the open items",
          });
        }
        if (e.type === "price_change" && typeof e.from === "number" && typeof e.to === "number") {
          const max = budgetMax(prof.criteria);
          if (max != null && e.from > max && e.to <= max) {
            add({
              ...base,
              id: `price_into_budget:${prof.profileId}:${e.id}`,
              type: "price_into_budget",
              at: e.at,
              atSource: e.atSource,
              why: `Price dropped from $${e.from.toLocaleString("en-US")} to $${e.to.toLocaleString("en-US")}, within ${prof.clientName}'s $${max.toLocaleString("en-US")} limit.`,
              nextAction: m.bucket === "confirmed" ? "Share with the client" : "Verify the open items",
            });
          }
        }
        if (e.type === "back_on_market") {
          add({
            ...base,
            id: `back_on_market_match:${prof.profileId}:${e.id}`,
            type: "back_on_market_match",
            at: e.at,
            atSource: e.atSource,
            why: `Returned to ${String(e.to)} (was ${String(e.from)}) and ${m.bucket === "confirmed" ? "meets" : "may meet"} ${prof.clientName}'s must-haves.`,
            nextAction: "Ask the listing agent what changed",
          });
        }
      }
      if (prev === "potential" && m.bucket === "confirmed") {
        add({
          ...base,
          id: `upgraded_to_confirmed:${prof.profileId}:${r.propertyId}`,
          type: "upgraded_to_confirmed",
          at: input.now,
          atSource: "observed",
          why: `Verified details now confirm every must-have for ${prof.clientName}.`,
          nextAction: "Share with the client",
        });
      }
      if (m.bucket === "confirmed" && r.listedAt.value != null && input.now - r.listedAt.value >= longDom) {
        const days = Math.floor((input.now - r.listedAt.value) / 86_400_000);
        add({
          ...base,
          id: `long_on_market_match:${prof.profileId}:${r.key}`,
          type: "long_on_market_match",
          at: r.listedAt.value,
          atSource: "source",
          why: `On market ${days}+ days and meets every must-have for ${prof.clientName}. Time on market alone doesn't indicate seller flexibility.`,
          nextAction: "Review history with the client",
        });
      }
    }
  }
  return { opportunities: [...out.values()].sort((a, b) => b.at - a.at || a.id.localeCompare(b.id)), snapshot };
}
