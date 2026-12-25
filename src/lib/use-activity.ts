"use client";

import { activityQuery } from "@/lib/demo-anchor";
import * as React from "react";
import type { ActivityEvent, ListingRecord } from "@/domain/activity";
import type { Property } from "@/domain/property";

export type ActivityPayload = {
  mode: "demo" | "live";
  now: number;
  connected: boolean;
  demo: boolean;
  message: string;
  records: ListingRecord[];
  events: ActivityEvent[];
  lastSuccessfulSyncAt: number | null;
  lastError?: string | null;
  properties: Property[];
};

/** Load Hot Sheet activity (demo or live) — shared by dashboard and queue. */
export function useActivity(mode: "demo" | "live" = "demo") {
  const [data, setData] = React.useState<ActivityPayload | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let alive = true;
    fetch(`/api/hot-sheet/activity?${activityQuery(mode)}`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 401 ? "Sign in to load activity." : r.status === 402 ? "Activity needs an active plan." : `HTTP ${r.status}`);
        return (await r.json()) as ActivityPayload;
      })
      .then((j) => alive && setData(j))
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [mode]);
  return { data, error };
}
