"use client";

import * as React from "react";
import Link from "next/link";
import type { Property } from "@/domain/property";
import { evaluateMatch, type RuleOutcome } from "@/domain/match";
import { sanitizeCriteria, emptyCriteria, criteriaOf, type SearchCriteria } from "@/domain/criteria";
import type { EvidenceSource } from "@/domain/evidence";
import { useEvidenceFn } from "@/lib/use-evidence";
import { useNow } from "@/lib/use-matches";
import { useUserState } from "@/components/providers/user-state";
import { EvidenceIndicator, MatchSummary } from "@/components/ui/status";
import { cn } from "@/lib/cn";

const SOURCE: Record<EvidenceSource, string> = {
  agent: "Agent confirmed",
  listing_agent: "Listing agent (reported)",
  builder: "Builder (reported)",
  buyer: "Buyer confirmed",
  mls: "MLS field",
  listing_text: "Listing remarks",
  floorplan: "Floor plan",
  provider: "Data provider",
  county: "County record",
  gis: "Map geometry (estimate)",
  ai_estimate: "AI estimate",
  approximation: "Approximation",
  user_entered: "Entered by user",
  demo: "Fictional demo data",
  unknown: "No source",
};
const OUTCOME: Record<RuleOutcome, { label: string; cls: string }> = {
  pass: { label: "Meets", cls: "text-confirmed" },
  fail: { label: "Does not meet", cls: "text-fail" },
  unknown: { label: "Unknown", cls: "text-review" },
  unverified: { label: "Not verified", cls: "text-review" },
  conflict: { label: "Sources conflict", cls: "text-review" },
};

function useActiveCriteria(): { criteria: SearchCriteria; source: string } {
  const { role, workspaces, activeWorkspaceId, savedSearches } = useUserState();
  const [draft, setDraft] = React.useState<SearchCriteria>(emptyCriteria);
  React.useEffect(() => {
    let d = emptyCriteria();
    try {
      const raw = localStorage.getItem("vastu-ready:search-draft:v2");
      if (raw) d = sanitizeCriteria(JSON.parse(raw));
    } catch {
      /* none */
    }
    queueMicrotask(() => setDraft(d));
  }, []);
  const client = role === "realtor" ? workspaces.find((w) => w.id === activeWorkspaceId) : undefined;
  const linked = client ? savedSearches.find((s) => s.workspaceId === client.id) : undefined;
  if (linked) return { criteria: criteriaOf(linked), source: `${client!.clientName}'s saved requirements` };
  return { criteria: draft, source: "your current Discover requirements" };
}

/**
 * Required criteria for this home: result, evidence state, source and date, with a
 * route to verify anything unknown. The hard-match status is shown on its own, never
 * blended into a score.
 */
export function RequirementsTable({ property }: { property: Property }) {
  const { criteria, source } = useActiveCriteria();
  const evidenceFn = useEvidenceFn();
  const now = useNow();
  if (!criteria.rules.length) {
    return (
      <p className="text-sm text-ink-2">
        No requirements set yet. <Link href="/feed" className="font-medium text-action underline-offset-2 hover:underline">Set them in Discover</Link> to see exactly how this home fits.
      </p>
    );
  }
  const match = evaluateMatch(criteria, evidenceFn(property), { now });
  const dt = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" }) : "—");
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MatchSummary match={match} max={2} />
        <span className="text-xs text-muted">Checked against {source}</span>
      </div>
      <div className="mt-3 overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[36rem] text-sm">
          <thead className="bg-surface-2 text-left text-xs text-ink-2">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">Requirement</th>
              <th scope="col" className="px-3 py-2 font-medium">Result</th>
              <th scope="col" className="px-3 py-2 font-medium">Evidence</th>
              <th scope="col" className="px-3 py-2 font-medium">Source · date</th>
              <th scope="col" className="px-3 py-2"><span className="sr-only">Action</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-2">
            {match.rules.map((r) => (
              <tr key={r.ruleId}>
                <td className="px-3 py-2.5 text-ink">
                  {r.label}
                  <span className="block text-xs text-muted">{r.hard ? (r.mode === "avoid" ? "Must avoid" : "Required") : r.mode === "avoid" ? "Prefer to avoid" : "Preferred"}</span>
                </td>
                <td className={cn("px-3 py-2.5 font-medium", OUTCOME[r.outcome].cls)}>{OUTCOME[r.outcome].label}</td>
                <td className="px-3 py-2.5">
                  <EvidenceIndicator state={r.evidence.state} />
                </td>
                <td className="px-3 py-2.5 text-xs text-ink-2">
                  {SOURCE[r.evidence.source]} · {dt(r.evidence.observedAt)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  {r.outcome !== "pass" && r.outcome !== "fail" ? (
                    <Link href="/verify" className="text-xs font-medium text-action hover:underline">
                      Verify
                    </Link>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
