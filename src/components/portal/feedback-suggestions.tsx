"use client";

import { buyerIds, normalizeWorkspace } from "@/domain/shared-workspace";

import * as React from "react";
import { Lightbulb } from "lucide-react";
import { Card, CardBody, Eyebrow } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { useAllProperties } from "@/lib/use-scored";
import { useEvidenceFn } from "@/lib/use-evidence";
import { criteriaOf } from "@/domain/criteria";
import { suggestFromFeedback, type FeedbackItem } from "@/domain/feedback";
import type { Workspace } from "@/domain/workspace";

/**
 * Agent-only: suggested additions to the client's search from their reactions.
 * Nothing changes until the agent applies a suggestion (recorded as an agent edit).
 */
export function FeedbackSuggestions({ ws }: { ws: Workspace }) {
  const { savedSearches, upsertSavedSearch } = useUserState();
  const props = useAllProperties();
  const evidenceFn = useEvidenceFn();
  const [hidden, setHidden] = React.useState<Set<string>>(new Set());
  const search = savedSearches.find((s) => s.workspaceId === ws.id);
  const byId = React.useMemo(() => new Map(props.map((p) => [p.id, p])), [props]);
  if (!search) return null;
  const criteria = criteriaOf(search);
  // Buyer-side decisions (per person) feed suggestions; the agent's own view is excluded.
  const nws = normalizeWorkspace(ws);
  const REACT = { shortlist: "love", interested: "like", pass: "pass" } as const;
  const feedback: FeedbackItem[] = nws.sharedHomes.flatMap((h) =>
    buyerIds(nws)
      .filter((id) => h.decisions?.[id])
      .map((id) => ({ propertyId: h.propertyId, reaction: REACT[h.decisions![id]], reasons: h.reasons?.[id] ?? [] })),
  );
  const suggestions = suggestFromFeedback(feedback, (id) => (byId.get(id) ? evidenceFn(byId.get(id)!) : null), criteria).filter((s) => !hidden.has(s.id));
  if (!suggestions.length) return null;
  return (
    <Card className="mb-4 border-forest">
      <CardBody>
        <Eyebrow className="flex items-center gap-1.5"><Lightbulb size={13} /> Suggested from {ws.clientName}&apos;s feedback</Eyebrow>
        <p className="mt-1 text-xs text-muted">Only soft preferences are suggested. Nothing changes in their search until you apply it.</p>
        <ul className="mt-2 divide-y divide-line-2">
          {suggestions.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <p className="text-sm font-medium text-ink">{s.label}</p>
                <p className="text-xs text-ink-2">{s.rationale}</p>
              </div>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  onClick={() => {
                    upsertSavedSearch({
                      ...search,
                      criteria: { ...criteria, rules: [...criteria.rules.filter((r) => r.field !== s.rule.field), { ...s.rule, id: `${s.rule.id}-${Date.now().toString(36)}` }] },
                      updatedBy: "agent",
                      updatedAt: Date.now(),
                    });
                    setHidden((h) => new Set(h).add(s.id));
                  }}
                >
                  Apply
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setHidden((h) => new Set(h).add(s.id))}>Dismiss</Button>
              </div>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
