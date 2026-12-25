"use client";

import { addHome, normalizeWorkspace, AGENT_ID } from "@/domain/shared-workspace";

import * as React from "react";
import Link from "next/link";
import { Sparkles, Plus, Check, Compass } from "lucide-react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { ButtonLink } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { useAllProperties } from "@/lib/use-scored";
import { useMatches } from "@/lib/use-matches";
import { criteriaOf, describeCriteria, emptyCriteria } from "@/domain/criteria";
import { formatUsd } from "@/lib/format";
import type { WorkspaceActor } from "@/domain/workspace";

/**
 * Per-client auto-matched shortlist. Runs the auto-match engine over available
 * inventory against the buyer's linked saved search — ranked best-fit first, with
 * the home's facing handled per the client's required/preferred setting. The
 * realtor can add any match to the shared workspace in one click.
 *
 * Inventory is whatever the catalog currently holds: the labeled sample homes
 * today, real NC listings once a licensed MLS feed is connected. Honest either
 * way — nothing here is fabricated.
 */
export function ClientAutoMatches({ workspaceId, actor }: { workspaceId: string; actor: WorkspaceActor }) {
  const { savedSearches, workspaces, updateWorkspace } = useUserState();
  const props = useAllProperties();

  const ws = workspaces.find((w) => w.id === workspaceId);
  const linked = savedSearches.filter((s) => s.workspaceId === workspaceId);
  const search = linked[0];

  const sharedIds = React.useMemo(() => new Set((ws?.sharedHomes ?? []).map((h) => h.propertyId)), [ws]);

  const criteria = React.useMemo(() => (search ? criteriaOf(search) : emptyCriteria()), [search]);
  const buckets = useMatches(criteria, props);
  // Qualified first (confirmed), then homes that need verification — never mixed.
  const matches = search ? [...buckets.confirmed, ...buckets.potential].slice(0, 12) : [];

  return (
    <Card>
      <CardBody>
        <div className="flex items-center justify-between gap-2">
          <Eyebrow>
            <span className="inline-flex items-center gap-1.5"><Sparkles size={13} /> Auto-matched homes</span>
          </Eyebrow>
          {search ? (
            <span className="flex gap-1">
              <Badge tone={buckets.confirmed.length ? "good" : "neutral"}>{buckets.confirmed.length} confirmed</Badge>
              <Badge tone="caution">{buckets.potential.length} to verify</Badge>
            </span>
          ) : null}
        </div>

        {!search ? (
          <div className="mt-2">
            <p className="text-sm text-ink-2">
              Link a saved search to this client to auto-surface homes that fit their criteria — budget, beds,
              baths, lot, commute, and facing.
            </p>
            <ButtonLink href="/searches/new" variant="secondary" size="sm" className="mt-3">Create a search</ButtonLink>
          </div>
        ) : (
          <>
            <p className="mt-1 text-xs text-muted">
              From <Link href={`/searches/${search.id}`} className="text-forest underline underline-offset-2">{search.name || "search"}</Link>:{" "}
              {describeCriteria(criteria)}. Confirmed matches first, then homes that need verification.
            </p>

            {matches.length === 0 ? (
              <p className="mt-3 text-sm text-ink-2">
                No available home meets these requirements yet. Loosen a criterion, or new matches appear here as
                inventory updates (live NC listings once a licensed MLS feed is connected).
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {matches.map(({ property, match }) => {
                  const already = sharedIds.has(property.id);
                  return (
                    <li key={property.id} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-2">
                      <div className="min-w-0">
                        <Link href={`/property/${property.id}`} className="block truncate text-sm font-medium text-ink hover:text-forest">
                          {property.address.line1}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                          <span>{property.price > 0 ? formatUsd(property.price) : "Price n/a"}</span>
                          <Badge tone={match.bucket === "confirmed" ? "good" : "caution"}>
                            {match.bucket === "confirmed" ? "Confirmed" : `Verify: ${match.unresolved.map((r) => r.label.split(":")[0]).slice(0, 2).join(", ")}`}
                          </Badge>
                          {criteria.vastuEnabled && match.rules.some((r) => r.field === "facing") ? (
                            <span className="inline-flex items-center gap-1"><Compass size={11} /> {match.rules.find((r) => r.field === "facing")!.reason}</span>
                          ) : null}
                        </div>
                      </div>
                      {actor === "realtor" ? (
                        already ? (
                          <span className="inline-flex shrink-0 items-center gap-1 text-xs text-forest"><Check size={13} /> Shared</span>
                        ) : (
                          <button
                            onClick={() => {
                              if (!ws) return;
                              // Explicit agent share of a suggested match (logged + deduplicated).
                              updateWorkspace(ws.id, (w) => addHome(normalizeWorkspace(w), AGENT_ID, { kind: "catalog", propertyId: property.id, note: "Matches the saved search" }, Date.now()).ws);
                            }}
                            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-sm border border-line-strong bg-surface px-2.5 text-xs font-medium text-ink hover:bg-surface-2 md:min-h-9"
                          >
                            <Plus size={12} /> Share
                          </button>
                        )
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
