"use client";

import * as React from "react";
import Link from "next/link";
import { Eye, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader, relativeTime } from "@/components/ui/status";
import { useUserState } from "@/components/providers/user-state";
import { newWorkspace } from "@/domain/workspace";
import { AGENT_ID, normalizeWorkspace, openTour, unreadCounts } from "@/domain/shared-workspace";
import { STAGE_LABEL } from "@/domain/crm";
import { seedDemoWorkspace } from "@/lib/demo-workspace";
import { useNow } from "@/lib/use-matches";
import { SharedClientsList } from "@/components/team/shared-clients-list";

function nextAction(ws: ReturnType<typeof normalizeWorkspace>): string {
  const requested = ws.sharedHomes.filter((h) => openTour(ws, h.propertyId)?.v2Status === "requested").length;
  if (requested) return `Confirm ${requested} tour request${requested === 1 ? "" : "s"}`;
  const unread = unreadCounts(ws, AGENT_ID).total;
  if (unread) return `Review ${unread} update${unread === 1 ? "" : "s"}`;
  if (!ws.sharedHomes.length) return "Share first homes";
  return "—";
}

export default function ClientsPage() {
  const { workspaces, upsertWorkspace, realtorProfile, role } = useUserState();
  const [clientName, setClientName] = React.useState("");
  const realtorName = realtorProfile?.name || "Your Agent";
  const now = useNow();
  const rows = workspaces.map(normalizeWorkspace).sort((a, b) => lastTouch(b) - lastTouch(a));

  return (
    <div className="container-page py-6">
      <PageHeader
        title="Clients"
        description="Each client has one shared workspace with you — homes, feedback, tours and conversations in one place."
        actions={
          <Button variant="secondary" size="sm" onClick={() => upsertWorkspace(seedDemoWorkspace(realtorName, "Sample Client"))}>
            Add sample workspace
          </Button>
        }
      />
      {role !== "realtor" ? <p className="mt-3 rounded-sm bg-review-soft px-3 py-2 text-sm text-review">You&apos;re in buyer mode. Switch to agent mode in Settings to manage clients.</p> : null}

      <div className="mt-5">
        <SharedClientsList />
      </div>

      <form
        className="mt-5 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!clientName.trim()) return;
          upsertWorkspace(newWorkspace(`ws-${Date.now().toString(36)}`, clientName.trim(), realtorName));
          setClientName("");
        }}
      >
        <label className="min-w-[14rem] flex-1 text-sm">
          <span className="font-medium text-ink">New client (saved in this browser)</span>
          <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Client name" className="mt-1 h-11 w-full rounded-sm border border-line-strong/60 bg-surface px-3 text-sm md:h-10" />
        </label>
        <Button type="submit" size="sm" disabled={!clientName.trim()}>
          <Plus size={16} aria-hidden /> Create workspace
        </Button>
      </form>

      <div className="mt-6">
        {rows.length === 0 ? (
          <EmptyState title="No client workspaces yet" body="Create one above, or add the sample workspace to see how buyers and agents collaborate." />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="border-b border-line text-left text-xs text-ink-2">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">Client</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Stage</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Homes</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Last activity</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Next action</th>
                  <th scope="col" className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-2">
                {rows.map((w) => {
                  const unread = unreadCounts(w, AGENT_ID).total;
                  return (
                    <tr key={w.id} className="hover:bg-surface-2/60">
                      <td className="px-4 py-3">
                        <Link href={`/workspace/${w.id}`} className="font-semibold text-ink hover:text-action">
                          {w.clientName}
                        </Link>
                        {unread ? <span className="ml-2 rounded-pill bg-action px-1.5 text-[0.68rem] font-semibold text-on-action">{unread} new</span> : null}
                      </td>
                      <td className="px-4 py-3 text-ink-2">{w.crm ? STAGE_LABEL[w.crm.stage] : "—"}</td>
                      <td className="px-4 py-3 tabular-nums text-ink-2">{w.sharedHomes.length}</td>
                      <td className="px-4 py-3 text-ink-2">{lastTouch(w) ? relativeTime(lastTouch(w), now) : "—"}</td>
                      <td className="px-4 py-3 text-ink">{nextAction(w)}</td>
                      <td className="px-4 py-3 text-right">
                        <Link href={`/workspace/${w.id}?view=client`} className="inline-flex min-h-9 items-center gap-1.5 rounded-sm px-2 text-xs font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
                          <Eye size={14} aria-hidden /> Buyer view
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function lastTouch(w: ReturnType<typeof normalizeWorkspace>): number {
  return Math.max(w.createdAt, ...w.sharedHomes.map((h) => h.lastActivityAt ?? h.at), ...(w.events ?? []).map((e) => e.at));
}
