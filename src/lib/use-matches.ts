"use client";

import * as React from "react";
import type { Property } from "@/domain/property";
import type { SearchCriteria } from "@/domain/criteria";
import { propertyEvidence, type EvidenceMap } from "@/domain/evidence";
import { useEvidenceFn } from "@/lib/use-evidence";
import { evaluateMatch, compareMatches, isNearMiss, type MatchResult } from "@/domain/match";

export type Matched = { id: string; property: Property; match: MatchResult };

/** Pure: evaluate + rank every property against criteria (shared by all surfaces). */
export function matchAll(
  criteria: SearchCriteria,
  props: Property[],
  now: number,
  listedAtById?: Record<string, number | null>,
  evidenceFn: (p: Property) => EvidenceMap = propertyEvidence,
): Matched[] {
  return props
    .map((p) => ({
      id: p.id,
      property: p,
      match: evaluateMatch(criteria, evidenceFn(p), { now, listedAt: listedAtById?.[p.id] ?? null }),
    }))
    .sort(compareMatches);
}

export function bucketize(all: Matched[]) {
  return {
    confirmed: all.filter((m) => m.match.bucket === "confirmed"),
    potential: all.filter((m) => m.match.bucket === "potential"),
    nearMiss: all.filter((m) => isNearMiss(m.match)),
    excluded: all.filter((m) => m.match.bucket === "fail"),
  };
}

/** Stable "now" per mount so results don't churn on every render. */
export function useNow(refreshMs = 60_000): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), refreshMs);
    return () => clearInterval(t);
  }, [refreshMs]);
  return now;
}

export function useMatches(criteria: SearchCriteria, props: Property[], listedAtById?: Record<string, number | null>) {
  const now = useNow();
  const evidenceFn = useEvidenceFn();
  return React.useMemo(
    () => bucketize(matchAll(criteria, props, now, listedAtById, evidenceFn)),
    [criteria, props, now, listedAtById, evidenceFn],
  );
}
