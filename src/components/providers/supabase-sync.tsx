"use client";

import * as React from "react";
import { useUserState } from "@/components/providers/user-state";
import { useAuth } from "@/components/providers/auth-provider";
import { remoteConfigured, loadRemote, saveRemote, pickPersisted } from "@/lib/persistence";

/**
 * Cross-device sync. Renders nothing. When Supabase is configured and a user is
 * signed in, it loads their state (on sign-in / on mount) and mirrors every
 * change back (debounced). When unconfigured or signed out, it's a complete
 * no-op and the app runs entirely on the local store — so the credential-free
 * demo is unaffected.
 */
export function SupabaseSync() {
  const state = useUserState();
  const { mergeRemote } = state;
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const loadedForRef = React.useRef<string | null>(null);

  // Load the signed-in user's remote state — re-runs when the user changes
  // (e.g. after sign-in). No-op when unconfigured or signed out.
  React.useEffect(() => {
    if (!remoteConfigured() || !userId || loadedForRef.current === userId) return;
    loadedForRef.current = userId;
    void loadRemote().then((remote) => {
      if (remote && Object.keys(remote).length > 0) mergeRemote(remote);
    });
  }, [userId, mergeRemote]);

  // Mirror changes back, debounced. saveRemote itself no-ops when signed out.
  React.useEffect(() => {
    if (!remoteConfigured() || !userId) return;
    const t = setTimeout(() => {
      void saveRemote(pickPersisted(state));
    }, 800);
    return () => clearTimeout(t);
  }, [state, userId]);

  return null;
}
