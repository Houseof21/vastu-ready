"use client";

import * as React from "react";
import { useHydrated, useUserState } from "@/components/providers/user-state";
import { useAuth } from "@/components/providers/auth-provider";
import { WorkspaceScreen } from "@/components/workspace/workspace-screen";
import { Skeleton } from "@/components/ui/status";
import { BuyerStart } from "@/components/workspace/buyer-start";
import { seedDemoWorkspace } from "@/lib/demo-workspace";
import { listSharedClients, type SharedClientRow } from "@/lib/shared-client-repo";
import { normalizeWorkspace, participantsOf } from "@/domain/shared-workspace";

/**
 * Buyer home: the shared workspace with their agent is the default landing page.
 * Signed-in buyers see the workspaces they were invited to (RLS); in demo mode the
 * workspace lives in this browser, and the sample is labelled as such.
 */
export default function BuyerHome() {
  const hydrated = useHydrated();
  const { user, configured, loading } = useAuth();
  const { workspaces, activeWorkspaceId, setActiveWorkspace, upsertWorkspace, actingAs, setActingAs } = useUserState();
  const [live, setLive] = React.useState<SharedClientRow[] | null>(null);
  const signedIn = configured && !!user;

  React.useEffect(() => {
    if (!signedIn) return;
    listSharedClients().then((r) => setLive(Array.isArray(r) ? r : []));
  }, [signedIn]);

  if (!hydrated || loading || (signedIn && live === null)) {
    return (
      <div className="container-page space-y-3 py-6">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  const options = signedIn ? (live ?? []).map((c) => ({ id: c.id, label: c.display_name })) : workspaces.map((w) => ({ id: w.id, label: `With ${w.realtorName}` }));
  const current = options.find((o) => o.id === activeWorkspaceId)?.id ?? options[0]?.id;

  if (!current) {
    return (
      <BuyerStart
        signedIn={signedIn}
        onSample={() => {
          const ws = seedDemoWorkspace("Sample Agent", "Sample client (fictional)");
          upsertWorkspace(ws);
          setActiveWorkspace(ws.id);
        }}
      />
    );
  }

  const demoWs = !signedIn ? workspaces.find((w) => w.id === current) : undefined;
  const buyers = demoWs ? participantsOf(normalizeWorkspace(demoWs)).filter((p) => p.role === "buyer") : [];

  return (
    <div>
      {options.length > 1 || buyers.length > 1 ? (
        <div className="container-page flex flex-wrap items-center gap-3 pt-4 text-sm">
          {options.length > 1 ? (
            <label className="flex items-center gap-2">
              <span className="text-ink-2">Workspace</span>
              <select value={current} onChange={(e) => setActiveWorkspace(e.target.value)} className="h-10 rounded-sm border border-line-strong bg-surface px-2 text-ink">
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {buyers.length > 1 ? (
            <label className="flex items-center gap-2">
              <span className="text-ink-2">Demo: acting as</span>
              <select value={actingAs} onChange={(e) => setActingAs(e.target.value)} className="h-10 rounded-sm border border-line-strong bg-surface px-2 text-ink">
                {buyers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      ) : null}
      <WorkspaceScreen id={current} embedded />
    </div>
  );
}
