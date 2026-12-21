"use client";

import * as React from "react";
import Link from "next/link";
import { Compass, Sparkles } from "lucide-react";
import { useHydrated, useUserState } from "@/components/providers/user-state";
import { useAuth } from "@/components/providers/auth-provider";
import { WorkspaceScreen } from "@/components/workspace/workspace-screen";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/status";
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
      <div className="container-page py-6">
        <PageHeader title="Your home search" description="When your agent invites you, your shared workspace appears here: homes either of you add, ratings, tour requests and a conversation for each home." />
        <EmptyState
          className="mt-6"
          icon={<Sparkles size={20} />}
          title="No shared workspace yet"
          body={signedIn ? "Ask your agent for an invite link. Meanwhile, start exploring homes on Discover." : "Try the sample workspace to see how it works (saved only in this browser), or start on Discover."}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {!signedIn ? (
                <Button
                  onClick={() => {
                    const ws = seedDemoWorkspace("Sample Agent", "You");
                    upsertWorkspace(ws);
                    setActiveWorkspace(ws.id);
                  }}
                >
                  Open sample workspace
                </Button>
              ) : null}
              <Link href="/feed" className="inline-flex min-h-11 items-center gap-1.5 rounded-sm border border-line-strong/50 px-4 text-sm font-medium text-ink hover:bg-surface-2">
                <Compass size={16} aria-hidden /> Discover homes
              </Link>
            </div>
          }
        />
      </div>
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
              <select value={current} onChange={(e) => setActiveWorkspace(e.target.value)} className="h-10 rounded-sm border border-line-strong/50 bg-surface px-2 text-ink">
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
              <select value={actingAs} onChange={(e) => setActingAs(e.target.value)} className="h-10 rounded-sm border border-line-strong/50 bg-surface px-2 text-ink">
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
