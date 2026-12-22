"use client";

import * as React from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { useWorkspaceRealtime } from "@/lib/realtime";
import { useAuth } from "@/components/providers/auth-provider";
import { useUserState } from "@/components/providers/user-state";
import { AGENT_ID, normalizeWorkspace, notificationsFor, unreadCounts, type EventType } from "@/domain/shared-workspace";

/**
 * Inbox across every workspace the viewer can see.
 *  - demo: computed from workspaces stored in this browser, as the current role;
 *  - live: workspace_events + the user's own notification_reads, both RLS-filtered.
 *    Refreshed on focus and every 60s (polling; no realtime claimed).
 */
export type InboxItem = {
  key: string;
  workspaceId: string;
  workspaceName: string;
  propertyId?: string;
  type: EventType;
  message: string;
  at: number;
  unread: boolean;
};

export type InboxState = { mode: "demo" | "live"; realtime: boolean; items: InboxItem[]; unread: number; loading: boolean; error: string | null; refresh: () => void };

const LIVE_MESSAGES: Partial<Record<EventType, string>> = {
  home_added: "A home was added",
  rated: "A home was rated",
  decided: "Someone gave feedback",
  commented: "New comment",
  replied: "New reply",
  tour_requested: "Tour requested",
  tour_suggested: "Tour suggested",
  tour_scheduled: "Tour scheduled",
  tour_rescheduled: "Tour rescheduled",
  tour_cancelled: "Tour cancelled",
  tour_completed: "Tour marked done",
  archived: "A home was archived",
  restored: "A home was restored",
};

async function loadLive(): Promise<{ items: InboxItem[] } | { error: string }> {
  const sb = getBrowserSupabase();
  if (!sb) return { error: "unavailable" };
  const { data: u } = await sb.auth.getUser();
  const me = u.user?.id;
  if (!me) return { error: "signed-out" };
  const [ev, reads, clients] = await Promise.all([
    sb.from("workspace_events").select("client_id,id,type,actor_id,property_id,at").neq("actor_id", me).order("at", { ascending: false }).limit(200),
    sb.from("notification_reads").select("client_id,scope,read_at").eq("user_id", me),
    sb.from("clients").select("id,display_name").limit(500),
  ]);
  if (ev.error) return { error: ev.error.message };
  const cursor = new Map<string, number>();
  for (const r of (reads.data ?? []) as { client_id: string; scope: string; read_at: string }[]) cursor.set(`${r.client_id}|${r.scope}`, Date.parse(r.read_at));
  const names = new Map(((clients.data ?? []) as { id: string; display_name: string }[]).map((c) => [c.id, c.display_name]));
  const items = ((ev.data ?? []) as { client_id: string; id: string; type: EventType; property_id: string | null; at: string }[]).map((e) => {
    const at = Date.parse(e.at);
    const read = Math.max(cursor.get(`${e.client_id}|all`) ?? 0, e.property_id ? cursor.get(`${e.client_id}|${e.property_id}`) ?? 0 : 0);
    return {
      key: `${e.client_id}:${e.id}`,
      workspaceId: e.client_id,
      workspaceName: names.get(e.client_id) ?? "Workspace",
      propertyId: e.property_id ?? undefined,
      type: e.type,
      message: LIVE_MESSAGES[e.type] ?? "New activity",
      at,
      unread: at > read,
    };
  });
  return { items };
}

export function useInbox(): InboxState {
  const { user, configured } = useAuth();
  const { workspaces, role, actingAs } = useUserState();
  const live = configured && !!user;
  const [liveItems, setLiveItems] = React.useState<InboxItem[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  const [loadedTick, setLoadedTick] = React.useState(-1);
  const loading = live && loadedTick !== tick;
  const refresh = React.useCallback(() => setTick((t) => t + 1), []);

  React.useEffect(() => {
    if (!live) return;
    let cancelled = false;
    loadLive().then((r) => {
      if (cancelled) return;
      setLoadedTick(tick);
      if ("error" in r) setError(r.error === "signed-out" ? null : "Couldn't load activity. Try again.");
      else {
        setError(null);
        setLiveItems(r.items);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [live, tick]);

  const realtime = useWorkspaceRealtime(live, null, refresh);
  React.useEffect(() => {
    if (!live) return;
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    const id = window.setInterval(refresh, 60_000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(id);
    };
  }, [live, refresh]);

  const demoItems = React.useMemo(() => {
    if (live) return [];
    const pid = role === "realtor" ? AGENT_ID : actingAs;
    return workspaces.flatMap((raw) => {
      const ws = normalizeWorkspace(raw);
      return notificationsFor(ws, pid, 100).map((n) => ({
        key: `${ws.id}:${n.id}`,
        workspaceId: ws.id,
        workspaceName: role === "realtor" ? ws.clientName : `With ${ws.realtorName}`,
        propertyId: n.propertyId,
        type: n.type,
        message: n.message,
        at: n.at,
        unread: n.unread,
      }));
    }).sort((a, b) => b.at - a.at);
  }, [live, workspaces, role, actingAs]);

  const items = live ? liveItems : demoItems;
  return { mode: live ? "live" : "demo", realtime, items, unread: items.filter((i) => i.unread).length, loading, error, refresh };
}

/** Unread count for one workspace in demo mode (used for list badges). */
export function demoUnread(raw: Parameters<typeof normalizeWorkspace>[0], pid: string): number {
  return unreadCounts(normalizeWorkspace(raw), pid).total;
}
