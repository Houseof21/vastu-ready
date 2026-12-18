"use client";

import * as React from "react";
import type { Property } from "@/domain/property";
import type { EvidenceMap } from "@/domain/evidence";
import { verifiedEvidence } from "@/domain/verification";
import { criteriaOf } from "@/domain/criteria";
import { useUserState } from "@/components/providers/user-state";

/** Evidence for a property including the user's recorded verifications. */
export function useEvidenceFn(): (p: Property) => EvidenceMap {
  const { verifications } = useUserState();
  return React.useCallback((p: Property) => verifiedEvidence(p, verifications), [verifications]);
}

export type ClientProfileRef = {
  profileId: string;
  clientId: string;
  clientName: string;
  criteria: ReturnType<typeof criteriaOf>;
  sharedPropertyIds: Set<string>;
};

/** The agent's own client profiles: saved searches linked to client workspaces. */
export function useClientProfiles(): ClientProfileRef[] {
  const { savedSearches, workspaces } = useUserState();
  return React.useMemo(
    () =>
      savedSearches
        .filter((s) => s.workspaceId && workspaces.some((w) => w.id === s.workspaceId))
        .map((s) => {
          const ws = workspaces.find((w) => w.id === s.workspaceId)!;
          return {
            profileId: s.id,
            clientId: ws.id,
            clientName: ws.clientName,
            criteria: criteriaOf(s),
            sharedPropertyIds: new Set(ws.sharedHomes.map((h) => h.propertyId)),
          };
        }),
    [savedSearches, workspaces],
  );
}
