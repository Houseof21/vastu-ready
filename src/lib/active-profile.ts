"use client";

import * as React from "react";
import { useUserState } from "@/components/providers/user-state";
import { criteriaOf, emptyCriteria, sanitizeCriteria, type SearchCriteria } from "@/domain/criteria";

/**
 * The one requirements profile a property is judged against, shared by the report's
 * fit summary and its requirements table.
 *
 * - "client": an agent focused on a client → that client's saved (approved) requirements.
 * - "buyer":  a buyer with a saved search (e.g. from the interview) → their newest one.
 * - "draft":  only unsaved Discover filters → usable for a per-requirement check, but
 *             never for a fit score (it isn't an approved profile).
 * - "none":   nothing set.
 */
export type ActiveProfile = {
  kind: "client" | "buyer" | "draft" | "none";
  criteria: SearchCriteria;
  /** Plain-language name of the profile, for "Checked against …". */
  source: string;
  /** True only for saved profiles (client / buyer), never drafts. */
  approved: boolean;
};

const DRAFT_KEY = "vastu-ready:search-draft:v2";

export function useActiveProfile(): ActiveProfile {
  const { role, workspaces, activeWorkspaceId, savedSearches } = useUserState();
  const [draft, setDraft] = React.useState<SearchCriteria>(emptyCriteria);
  React.useEffect(() => {
    let d = emptyCriteria();
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) d = sanitizeCriteria(JSON.parse(raw));
    } catch {
      /* none saved */
    }
    queueMicrotask(() => setDraft(d));
  }, []);

  if (role === "realtor") {
    const client = workspaces.find((w) => w.id === activeWorkspaceId);
    const linked = client ? savedSearches.find((s) => s.workspaceId === client.id) : undefined;
    if (client && linked) return { kind: "client", criteria: criteriaOf(linked), source: `${client.clientName}'s saved requirements`, approved: true };
  } else {
    const own = [...savedSearches]
      .filter((s) => criteriaOf(s).rules.length > 0)
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
    if (own) return { kind: "buyer", criteria: criteriaOf(own), source: `your saved search “${own.name}”`, approved: true };
  }
  if (draft.rules.length) return { kind: "draft", criteria: draft, source: "your current Discover filters (not saved)", approved: false };
  return { kind: "none", criteria: emptyCriteria(), source: "", approved: false };
}
