import type { Property } from "./property";
import type { EvidenceMap } from "./evidence";
import type { SearchCriteria } from "./criteria";
import { evaluateMatch, type MatchResult, type RuleResult } from "./match";
import { listingAgentQuestions } from "./verification";

/**
 * Pre-tour qualification checklist for one property against one client profile.
 * Must-haves are pass / fail / needs-confirmation (never a green check for unknown).
 * Questions are generated ONLY for unresolved requirements and conflicts. A remote
 * checklist reduces wasted visits but never replaces inspection or due diligence.
 */

export type ChecklistItem = {
  label: string;
  status: "pass" | "fail" | "confirm";
  detail: string;
  source: string;
};

export type PreTour = {
  match: MatchResult;
  mustHaves: ChecklistItem[];
  preferences: ChecklistItem[];
  questions: { field: string; question: string }[];
  verdict: string;
};

const SOURCE_LABEL: Record<string, string> = {
  agent: "Agent-confirmed",
  buyer: "Buyer-confirmed",
  listing_agent: "Listing agent (unverified)",
  mls: "MLS",
  county: "County record",
  floorplan: "Floor plan",
  provider: "Listing data provider",
  listing_text: "Listing remarks",
  gis: "GIS estimate",
  ai_estimate: "AI estimate",
  approximation: "Approximation",
  user_entered: "Entered manually",
  demo: "Demo data (fictional)",
  unknown: "No data",
};

function item(r: RuleResult): ChecklistItem {
  return {
    label: r.label,
    status: r.outcome === "pass" ? "pass" : r.outcome === "fail" ? "fail" : "confirm",
    detail: r.reason,
    source: SOURCE_LABEL[r.evidence.source] ?? r.evidence.source,
  };
}

export function preTourChecklist(criteria: SearchCriteria, evidence: EvidenceMap, ctx: { now: number; listedAt?: number | null }): PreTour {
  const match = evaluateMatch(criteria, evidence, ctx);
  const mustHaves = match.rules.filter((r) => r.hard).map(item);
  const preferences = match.rules.filter((r) => !r.hard).map(item);
  const questions = listingAgentQuestions(match.unresolved.filter((u) => u.ruleId !== "activity-window").map((u) => u.field));
  const verdict =
    match.bucket === "confirmed"
      ? "Qualified on available evidence — every must-have is backed by data or a confirmation."
      : match.bucket === "potential"
        ? `Potential match — ${match.unresolved.length} must-have(s) still need confirmation before touring.`
        : `Doesn't qualify — ${match.failed.map((f) => f.label).join("; ")}.`;
  return { match, mustHaves, preferences, questions, verdict };
}

/** Plain-text export for copying into an email/text the AGENT sends themselves. */
export function preTourText(p: Property, clientName: string, t: PreTour): string {
  const mark = { pass: "✓", fail: "✗", confirm: "?" } as const;
  const lines = [
    `Pre-tour checklist — ${p.address.line1}, ${p.address.city}${p.isDemo ? " (FICTIONAL DEMO HOME)" : ""}`,
    `Client: ${clientName}`,
    `Status: ${t.verdict}`,
    "",
    "Must-haves:",
    ...t.mustHaves.map((m) => `  ${mark[m.status]} ${m.detail} [${m.source}]`),
  ];
  if (t.questions.length) {
    lines.push("", "Questions for the listing agent:", ...t.questions.map((q, i) => `  ${i + 1}. ${q.question}`));
  }
  lines.push("", "Remote checks reduce wasted showings but don't replace an inspection, measurements, or due diligence.");
  return lines.join("\n");
}
