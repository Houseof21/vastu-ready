"use client";

import * as React from "react";
import { useUserState } from "@/components/providers/user-state";
import { useAuth } from "@/components/providers/auth-provider";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { AGENT_ID, normalizeWorkspace, participantsOf } from "@/domain/shared-workspace";
import { criteriaOf, sanitizeCriteria, type SearchCriteria } from "@/domain/criteria";
import type { Workspace } from "@/domain/workspace";
import { useWorkspaceRealtime } from "@/lib/realtime";
import { demoBackend, liveBackend, loadLiveWorkspace, type WorkspaceBackend } from "@/lib/workspace-backend";

export type WorkspaceHandle = {
  status: "loading" | "ready" | "missing" | "error";
  error?: string;
  ws?: Workspace;
  /** Viewer's participant id. */
  me: string;
  isAgentSide: boolean;
  backend?: WorkspaceBackend;
  /** True only while a Realtime subscription is delivering updates (live mode). */
  realtime: boolean;
  /** Agreed household requirements, else the linked saved search; null = none set. */
  criteria: SearchCriteria | null;
  reload: () => void;
};

/**
 * Resolves a workspace either from this browser (demo, `source="demo"`) or from
 * Supabase (`source="live"`, a client id), with the matching action backend.
 * `view="client"` lets the agent preview exactly what the buyer sees (demo only).
 */
export function useWorkspace(id: string, source: "demo" | "live", view?: "client"): WorkspaceHandle {
  const { workspaces, role, actingAs, updateWorkspace, savedSearches } = useUserState();
  const { user } = useAuth();
  const [live, setLive] = React.useState<{ ws: Workspace; me: string; criteria: SearchCriteria | null } | { error: string } | null>(null);
  const [tick, setTick] = React.useState(0);
  const reload = React.useCallback(() => setTick((t) => t + 1), []);
  const realtime = useWorkspaceRealtime(source === "live" && !!user, source === "live" ? id : null, reload);
  // Fallback: refresh live workspaces when the tab regains focus and every 60s.
  React.useEffect(() => {
    if (source !== "live" || realtime) return;
    const onFocus = () => reload();
    window.addEventListener("focus", onFocus);
    const t = window.setInterval(reload, 60_000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(t);
    };
  }, [source, realtime, reload]);

  React.useEffect(() => {
    if (source !== "live") return;
    let cancelled = false;
    (async () => {
      const r = await loadLiveWorkspace(id);
      if (cancelled) return;
      if ("error" in r) return setLive(r);
      let criteria: SearchCriteria | null = null;
      const sb = getBrowserSupabase();
      if (sb) {
        const { data } = await sb.from("client_profiles").select("criteria").eq("client_id", id).order("version", { ascending: false }).limit(1);
        if (data?.[0]) criteria = sanitizeCriteria((data[0] as { criteria: unknown }).criteria);
      }
      if (!cancelled) setLive({ ...r, criteria });
    })();
    return () => {
      cancelled = true;
    };
  }, [source, id, tick, user?.id]);

  const raw = source === "demo" ? workspaces.find((w) => w.id === id) : undefined;
  const demoWs = React.useMemo(() => (raw ? normalizeWorkspace(raw) : undefined), [raw]);
  const demoMe = role === "realtor" && view !== "client" ? AGENT_ID : actingAs;
  const validDemoMe = demoWs && participantsOf(demoWs).some((p) => p.id === demoMe) ? demoMe : role === "realtor" && view !== "client" ? AGENT_ID : "buyer";
  const demoCriteria = React.useMemo(() => {
    if (!demoWs) return null;
    if (demoWs.household?.agreed) return demoWs.household.agreed;
    const s = savedSearches.find((x) => x.workspaceId === demoWs.id);
    return s ? criteriaOf(s) : null;
  }, [demoWs, savedSearches]);

  const demoUpdate = React.useCallback(
    (wid: string, fn: (w: Workspace) => Workspace) => updateWorkspace(wid, (w) => fn(normalizeWorkspace(w))),
    [updateWorkspace],
  );
  const demoBe = React.useMemo(() => (demoWs ? demoBackend(demoWs.id, validDemoMe, demoUpdate) : undefined), [demoWs?.id, validDemoMe, demoUpdate]); // eslint-disable-line react-hooks/exhaustive-deps

  const liveReady = live && !("error" in live) ? live : null;
  const liveBe = React.useMemo(() => (liveReady ? liveBackend(id, liveReady.me === AGENT_ID, reload) : undefined), [liveReady?.me, id, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  if (source === "demo") {
    if (!demoWs) return { status: "missing", me: validDemoMe, isAgentSide: false, criteria: null, reload, realtime: false };
    return { status: "ready", realtime: false, ws: demoWs, me: validDemoMe, isAgentSide: validDemoMe === AGENT_ID, backend: demoBe, criteria: demoCriteria, reload };
  }
  if (!live) return { status: "loading", me: "buyer", isAgentSide: false, criteria: null, reload, realtime };
  if ("error" in live) return { status: "error", error: live.error, me: "buyer", isAgentSide: false, criteria: null, reload, realtime };
  return { status: "ready", realtime, ws: live.ws, me: live.me, isAgentSide: live.me === AGENT_ID, backend: liveBe, criteria: live.criteria, reload };
}
