"use client";

import * as React from "react";
import { CompareTable } from "./compare-table";
import { Button } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { compareResult } from "@/ai";
import { useScoredForIds, usePreferences } from "@/lib/use-scored";

export function CompareView() {
  const { compare, clearCompare } = useUserState();
  const prefs = usePreferences();
  const rows = useScoredForIds(compare);

  // Comparison is deterministic — derive it synchronously, no effect needed.
  const ai = React.useMemo(
    () =>
      rows.length >= 2
        ? compareResult({
            items: rows.map((r) => ({ property: r.property, analysis: r.analysis })),
            prefs,
          })
        : null,
    [rows, prefs],
  );

  if (rows.length < 2) return null;

  return (
    <details className="rounded-lg border border-line bg-surface">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
        Advisor view and scores
        <span className="text-xs font-normal text-ink-2">Weighted by your preferences</span>
      </summary>
      <div className="space-y-4 border-t border-line-2 p-4">
        {ai ? (
          <div className="space-y-2">
            {ai.reasoning.map((p, i) => (
              <p key={i} className="text-[0.95rem] leading-relaxed text-ink-2">
                {p}
              </p>
            ))}
          </div>
        ) : null}
        <CompareTable rows={rows} pickId={ai?.pickPropertyId} />
        <Button variant="ghost" size="sm" onClick={clearCompare}>
          Clear comparison
        </Button>
      </div>
    </details>
  );
}
