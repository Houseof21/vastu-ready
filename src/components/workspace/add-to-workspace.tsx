"use client";

import * as React from "react";
import Link from "next/link";
import { Share2 } from "lucide-react";
import { useUserState } from "@/components/providers/user-state";
import { useAuth } from "@/components/providers/auth-provider";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AGENT_ID, normalizeWorkspace } from "@/domain/shared-workspace";
import { demoBackend, liveBackend } from "@/lib/workspace-backend";
import { listSharedClients } from "@/lib/shared-client-repo";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/cn";

/**
 * "Add to workspace" from Discover or a property report. Agents pick which
 * client's workspace; buyers add to their own. Adding a home that's already there
 * opens it instead of duplicating it.
 */
export function AddToWorkspaceButton({ propertyId, className, compact = false }: { propertyId: string; className?: string; compact?: boolean }) {
  const { role } = useUserState();
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-sm border border-line-strong/50 bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-2 md:min-h-9", className)}
      >
        <Share2 size={15} aria-hidden />
        {compact ? <span className="sr-only">Add to workspace</span> : role === "realtor" ? "Share with client" : "Add to workspace"}
      </button>
      {open ? <AddToWorkspaceDialog propertyId={propertyId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function AddToWorkspaceDialog({ propertyId, onClose }: { propertyId: string; onClose: () => void }) {
  const { workspaces, role, actingAs, updateWorkspace, activeWorkspaceId } = useUserState();
  const { user, configured } = useAuth();
  const live = configured && !!user;
  const [targets, setTargets] = React.useState<{ id: string; label: string; agentSide: boolean }[] | null>(null);
  const [target, setTarget] = React.useState<string>("");
  const [note, setNote] = React.useState("");
  const [result, setResult] = React.useState<{ id: string; status: "added" | "existing" } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    (async () => {
      let list: { id: string; label: string; agentSide: boolean }[];
      if (live) {
        const rows = await listSharedClients();
        const sb = getBrowserSupabase();
        const roles = sb && Array.isArray(rows) ? await Promise.all(rows.map((r) => sb.rpc("my_client_role", { cid: r.id }).then((x) => x.data as string | null))) : [];
        list = Array.isArray(rows) ? rows.map((r, i) => ({ id: r.id, label: r.display_name, agentSide: roles[i] === "agent" })) : [];
      } else {
        list = workspaces.map((w) => ({ id: w.id, label: role === "realtor" ? w.clientName : `With ${w.realtorName}`, agentSide: role === "realtor" }));
      }
      setTargets(list);
      setTarget((t) => (list.some((x) => x.id === t) ? t : list.find((x) => x.id === activeWorkspaceId)?.id ?? list[0]?.id ?? ""));
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function add() {
    const t = targets?.find((x) => x.id === target);
    if (!t) return;
    setBusy(true);
    setError(null);
    const backend = live
      ? liveBackend(t.id, t.agentSide, () => undefined)
      : demoBackend(t.id, role === "realtor" ? AGENT_ID : actingAs, (id, fn) => updateWorkspace(id, (w) => fn(normalizeWorkspace(w))));
    const r = await backend.addHome({ kind: "catalog", propertyId, note });
    setBusy(false);
    if (r.error) setError(r.error);
    else setResult({ id: t.id, status: r.status ?? "added" });
  }

  return (
    <>
      <Dialog
        open
        onClose={onClose}
        title={role === "realtor" ? "Share with a client" : "Add to your workspace"}
        description="Everyone in the workspace can rate it, discuss it and request a tour."
        variant="sheet"
        footer={
          result ? (
            <>
              <Button variant="secondary" size="sm" onClick={onClose}>
                Done
              </Button>
              <Link href={`/workspace/${result.id}?home=${encodeURIComponent(propertyId)}`} className="inline-flex min-h-11 items-center rounded-sm bg-action px-4 text-sm font-semibold text-on-action md:min-h-9">
                Open in workspace
              </Link>
            </>
          ) : (
            <Button size="sm" onClick={add} disabled={busy || !target}>
              {role === "realtor" ? "Share" : "Add"}
            </Button>
          )
        }
      >
        {targets === null ? (
          <p className="text-sm text-ink-2">Loading workspaces…</p>
        ) : targets.length === 0 ? (
          <p className="text-sm text-ink-2">
            {role === "realtor" ? (
              <>
                No client workspaces yet. <Link href="/clients" className="font-semibold text-action underline">Create one on Clients</Link>.
              </>
            ) : (
              <>
                You don&apos;t have a shared workspace yet. <Link href="/home" className="font-semibold text-action underline">See how it works</Link>.
              </>
            )}
          </p>
        ) : result ? (
          <p role="status" className="text-sm text-ink">
            {result.status === "existing" ? "Already in that workspace — nothing was duplicated." : "Added. Everyone in the workspace will see it in their activity."}
          </p>
        ) : (
          <div className="space-y-3">
            {targets.length > 1 || role === "realtor" ? (
              <label className="block text-sm">
                <span className="font-medium text-ink">{role === "realtor" ? "Client" : "Workspace"}</span>
                <select value={target} onChange={(e) => setTarget(e.target.value)} className="mt-1 h-11 w-full rounded-sm border border-line-strong/60 bg-surface px-2 text-sm">
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="block text-sm">
              <span className="font-medium text-ink">Note (optional)</span>
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Why it's worth a look" className="mt-1 h-11 w-full rounded-sm border border-line-strong/60 bg-surface px-3 text-sm" />
            </label>
            {error ? (
              <p role="alert" className="text-sm text-fail">
                {error}
              </p>
            ) : null}
          </div>
        )}
      </Dialog>
    </>
  );
}
