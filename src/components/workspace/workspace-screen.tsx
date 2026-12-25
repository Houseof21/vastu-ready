"use client";

import { ViewerPreview } from "./viewer";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useUserState, useHydrated } from "@/components/providers/user-state";
import { useAuth } from "@/components/providers/auth-provider";
import { SharedWorkspace } from "@/components/workspace/shared-workspace";
import { useWorkspace } from "@/components/workspace/use-workspace";
import { WorkspaceExtras } from "@/components/portal/workspace-board";
import { ClientAutoMatches } from "@/components/portal/client-auto-matches";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/status";

/**
 * Shared workspace screen (used by /workspace/[id] and the buyer home). A workspace
 * stored in this browser opens in demo
 * mode; otherwise, when signed in, the id is a shared client in Supabase (RLS decides
 * access). `?view=client` lets an agent preview exactly what the buyer sees (demo).
 */
export function WorkspaceScreen({ id, embedded = false }: { id: string; embedded?: boolean }) {
  const search = useSearchParams();
  const hydrated = useHydrated();
  const { workspaces, role } = useUserState();
  const { user, configured, loading } = useAuth();
  const isDemo = workspaces.some((w) => w.id === id);
  const view = search.get("view") === "client" ? "client" : undefined;
  const handle = useWorkspace(id, isDemo ? "demo" : "live", view);

  if (!hydrated || loading) return <Loading />;

  if (!isDemo && !(configured && user)) {
    return (
      <div className="container-page py-8">
        <EmptyState
          title="Workspace not found on this device"
          body={configured ? "Sign in to open a shared workspace you've been invited to." : "In demo mode, workspaces are saved in this browser only. Create one from Clients."}
          action={
            <Link href={configured ? `/sign-in?next=/workspace/${id}` : role === "realtor" ? "/clients" : "/home"} className="inline-flex min-h-11 items-center rounded-sm bg-action px-4 text-sm font-semibold text-on-action">
              {configured ? "Sign in" : "Go back"}
            </Link>
          }
        />
      </div>
    );
  }
  if (handle.status === "loading") return <Loading />;
  if (handle.status === "error" || handle.status === "missing" || !handle.ws || !handle.backend) {
    return (
      <div className="container-page py-8">
        <ErrorState title="Can't open this workspace" body={handle.error ?? "It may have been removed, or you don't have access."} onRetry={handle.reload} />
      </div>
    );
  }
  const agentView = handle.isAgentSide;
  return (
    <div className="container-page py-2 pb-10">
      {agentView && !embedded ? (
        <Link href="/clients" className="mt-2 inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink">
          <ArrowLeft size={16} aria-hidden /> Clients
        </Link>
      ) : null}
      {view === "client" ? (
        <p className="mt-2 rounded-sm bg-estimated-soft px-3 py-2 text-sm text-estimated">
          Previewing what the buyer sees. Private notes and assessments are hidden. <Link className="font-semibold underline" href={`/workspace/${id}`}>Back to agent view</Link>
        </p>
      ) : null}
      <ViewerPreview previewing={view === "client"}>
      <SharedWorkspace
        ws={handle.ws}
        me={handle.me}
        backend={handle.backend}
        criteria={handle.criteria}
        mode={handle.backend.mode}
        realtime={handle.realtime}
        inviteHref={agentView && handle.backend.mode === "live" ? `/team/clients/${id}#invite` : undefined}
      />
      </ViewerPreview>
      {isDemo ? (
        <div className="mt-8 grid gap-5 xl:grid-cols-2 [&>*]:min-w-0">
          {agentView ? <ClientAutoMatches workspaceId={id} actor="realtor" /> : null}
          <WorkspaceExtras workspaceId={id} actor={agentView ? "realtor" : "client"} />
        </div>
      ) : null}
    </div>
  );
}

function Loading() {
  return (
    <div className="container-page space-y-3 py-6" aria-busy="true" aria-label="Loading workspace">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-10 w-full max-w-xl" />
      <div className="grid gap-4 lg:grid-cols-[30rem_1fr]">
        <div className="space-y-2">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="hidden h-96 lg:block" />
      </div>
    </div>
  );
}
