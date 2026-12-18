"use client";

import * as React from "react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { useUserState } from "@/components/providers/user-state";
import { useClientProfiles } from "@/lib/use-evidence";
import { useNow } from "@/lib/use-matches";
import { criteriaOf, describeCriteria, emptyCriteria, sanitizeCriteria } from "@/domain/criteria";
import { matchBuilds } from "@/domain/builder";
import { demoInventory } from "@/data/demo-builders";
import { formatUsd } from "@/lib/format";

/**
 * Lot + floor-plan options matched against a profile. Builder confirmation decides
 * buildability and installed facing; prices are itemized estimates with a date.
 */
export function NewConstruction() {
  const { savedSearches } = useUserState();
  const clients = useClientProfiles();
  const now = useNow();
  const [draft, setDraft] = React.useState(emptyCriteria);
  React.useEffect(() => {
    let d = emptyCriteria();
    try {
      const raw = window.localStorage.getItem("vastu-ready:search-draft:v2");
      if (raw) d = sanitizeCriteria(JSON.parse(raw));
    } catch {
      /* ignore */
    }
    queueMicrotask(() => setDraft(d));
  }, []);
  const options = [
    { id: "draft", label: "Current Search draft", criteria: draft },
    ...clients.map((c) => ({ id: c.profileId, label: c.clientName, criteria: c.criteria })),
    ...savedSearches.filter((s) => !s.workspaceId).map((s) => ({ id: s.id, label: s.name, criteria: criteriaOf(s) })),
  ];
  const [sel, setSel] = React.useState("draft");
  const chosen = options.find((o) => o.id === sel) ?? options[0];
  const inv = React.useMemo(() => demoInventory(now), [now]);
  const results = matchBuilds(chosen.criteria, inv, now).filter((r) => r.match.bucket !== "fail");

  return (
    <div>
      <Eyebrow>Discover</Eyebrow>
      <h1 className="font-display text-3xl font-semibold text-ink">New construction</h1>
      <p className="mt-1 max-w-2xl text-ink-2">Available lots and floor plans that fit a search. A lot&apos;s street frontage isn&apos;t the house&apos;s facing — facing is only confirmed when the builder confirms the plan, lot and orientation.</p>
      {inv.demo ? <p className="mt-4 rounded-lg border border-line bg-gold-soft px-4 py-2 text-sm text-ink-2">Demo inventory — fictional builders and communities. No builder feed is connected.</p> : null}
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-ink-2">
        <label>Match against{" "}
          <select value={chosen.id} onChange={(e) => setSel(e.target.value)} className="rounded border border-line bg-surface px-2 py-1 text-sm">
            {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        <span className="text-xs text-muted">{describeCriteria(chosen.criteria)} · inventory as of {new Date(inv.asOf).toLocaleDateString()}</span>
      </div>
      <div className="mt-4 space-y-3">
        {results.map((r) => (
          <Card key={`${r.lot.id}-${r.plan.id}`}>
            <CardBody>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-display text-lg font-semibold text-ink">{r.plan.name} on Lot {r.lot.lotNumber}</p>
                  <p className="text-sm text-ink-2">{r.lot.community} · {r.lot.city} · {r.plan.builder}</p>
                  <p className="text-sm text-ink-2">{r.plan.beds} bd · {r.plan.baths} ba · {r.plan.sqft.toLocaleString()} sq ft · {r.plan.stories} story · primary {r.plan.primaryLevel ?? "unknown"} level</p>
                </div>
                <div className="text-right">
                  <Badge tone={r.match.bucket === "confirmed" ? "good" : "caution"}>{r.match.bucket === "confirmed" ? "Confirmed fit" : "Needs builder confirmation"}</Badge>
                  <p className="mt-1 text-sm text-ink">Est. {formatUsd(r.priceEstimate.total)}</p>
                  <p className="text-xs text-muted">Base {formatUsd(r.priceEstimate.base)} + lot {formatUsd(r.priceEstimate.lotPremium)} · options extra</p>
                </div>
              </div>
              {r.notes.length || r.match.unresolved.length ? (
                <ul className="mt-2 space-y-0.5 text-xs text-ink-2">
                  {r.match.unresolved.map((u) => <li key={u.ruleId}>? {u.reason}</li>)}
                  {r.notes.map((n) => <li key={n}>• {n}</li>)}
                </ul>
              ) : null}
            </CardBody>
          </Card>
        ))}
        {!results.length ? <Card><CardBody className="text-sm text-ink-2">No lot/plan combination fits this search.</CardBody></Card> : null}
      </div>
      <p className="mt-4 text-xs text-muted">Prices are estimates for comparison, not final prices. Confirm availability, buildability, orientation and pricing with the builder.</p>
    </div>
  );
}
