import type { EvidenceMap } from "./evidence";
import type { SearchCriteria } from "./criteria";
import { evaluateMatch, type MatchResult } from "./match";

/**
 * Reverse matching: evaluate ONE listing against every authorized client profile.
 * Counts are exact per bucket and independent per client; whether the home was
 * already shared with that client is reported so it isn't shared twice.
 * Callers pass only profiles the current user may see (their own clients).
 */

export type ClientProfile = {
  profileId: string;
  clientId: string | null;
  clientName: string;
  criteria: SearchCriteria;
  /** Property ids already shared with this client. */
  sharedPropertyIds: Set<string>;
};

export type ClientHit = {
  profileId: string;
  clientId: string | null;
  clientName: string;
  match: MatchResult;
  alreadyShared: boolean;
};

export type ReverseMatch = { confirmed: ClientHit[]; potential: ClientHit[] };

export function reverseMatch(
  propertyId: string,
  evidence: EvidenceMap,
  profiles: ClientProfile[],
  ctx: { now: number; listedAt: number | null },
): ReverseMatch {
  const confirmed: ClientHit[] = [];
  const potential: ClientHit[] = [];
  for (const p of profiles) {
    const match = evaluateMatch(p.criteria, evidence, ctx);
    if (match.bucket === "fail") continue;
    const hit = { profileId: p.profileId, clientId: p.clientId, clientName: p.clientName, match, alreadyShared: p.sharedPropertyIds.has(propertyId) };
    (match.bucket === "confirmed" ? confirmed : potential).push(hit);
  }
  const byName = (a: ClientHit, b: ClientHit) => a.clientName.localeCompare(b.clientName) || a.profileId.localeCompare(b.profileId);
  return { confirmed: confirmed.sort(byName), potential: potential.sort(byName) };
}
