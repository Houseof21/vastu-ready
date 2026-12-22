"use client";

import * as React from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";

/**
 * Subscribes to new workspace activity (Supabase Realtime, RLS-filtered) and calls
 * `onChange`. Returns true only once the subscription is actually live, so the UI
 * never claims real-time updates it isn't receiving. Polling stays as the fallback.
 */
export function useWorkspaceRealtime(enabled: boolean, clientId: string | null, onChange: () => void): boolean {
  const [live, setLive] = React.useState(false);
  const cb = React.useRef(onChange);
  React.useEffect(() => {
    cb.current = onChange;
  });
  React.useEffect(() => {
    if (!enabled) return;
    const sb = getBrowserSupabase();
    if (!sb) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const channel = sb
      .channel(`ws-events-${clientId ?? "all"}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "workspace_events", ...(clientId ? { filter: `client_id=eq.${clientId}` } : {}) },
        () => {
          // Coalesce bursts (one action can write several events).
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => cb.current(), 400);
        },
      )
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
    return () => {
      if (timer) clearTimeout(timer);
      setLive(false);
      void sb.removeChannel(channel);
    };
  }, [enabled, clientId]);
  return live;
}
