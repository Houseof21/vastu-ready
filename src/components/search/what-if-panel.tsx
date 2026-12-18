"use client";

import * as React from "react";
import { SlidersHorizontal } from "lucide-react";
import { Card, CardBody, Eyebrow } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { simulateFlexibility } from "@/domain/what-if";
import type { SearchCriteria } from "@/domain/criteria";
import type { Property } from "@/domain/property";
import { useEvidenceFn } from "@/lib/use-evidence";
import { useNow } from "@/lib/use-matches";

/**
 * Search flexibility: one-change scenarios with exact confirmed / potential
 * deltas on the current inventory. Nothing changes until the user applies one.
 */
export function WhatIfPanel({
  criteria,
  props,
  onApply,
  applyLabel = "Try this",
}: {
  criteria: SearchCriteria;
  props: Property[];
  onApply?: (c: SearchCriteria) => void;
  applyLabel?: string;
}) {
  const evidenceFn = useEvidenceFn();
  const now = useNow();
  const w = React.useMemo(
    () => simulateFlexibility(criteria, props.map((p) => ({ ev: evidenceFn(p), listedAt: null })), now),
    [criteria, props, evidenceFn, now],
  );
  if (!criteria.rules.some((r) => r.mode === "required") && criteria.activityWindowHours == null) return null;

  return (
    <Card>
      <CardBody>
        <Eyebrow className="flex items-center gap-1.5"><SlidersHorizontal size={13} /> What if you were flexible?</Eyebrow>
        <p className="mt-1 text-xs text-muted">
          Now: {w.baseline.confirmed} confirmed · {w.baseline.potential} need verification, on {props.length} homes as of{" "}
          {new Date(w.snapshotAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. Each scenario changes one thing; your
          search stays as it is unless you choose to apply one. This isn&apos;t financial advice.
        </p>
        {w.scenarios.length ? (
          <ul className="mt-3 divide-y divide-line-2">
            {w.scenarios.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">{s.label}</p>
                  <p className="text-xs text-ink-2">
                    {s.confirmed} confirmed ({s.gainConfirmed >= 0 ? "+" : ""}{s.gainConfirmed}) · {s.potential} to verify
                  </p>
                </div>
                {onApply ? <Button size="sm" variant="ghost" onClick={() => onApply(s.criteria)}>{applyLabel}</Button> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-ink-2">No single change adds homes right now.</p>
        )}
      </CardBody>
    </Card>
  );
}
