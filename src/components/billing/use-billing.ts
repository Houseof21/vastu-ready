"use client";

import * as React from "react";
import type { Feature, PlanId } from "@/domain/billing";

export type BillingStatus = {
  configured: boolean;
  enforced: boolean;
  signedIn: boolean;
  plan: PlanId;
  viaTeam: boolean;
  status: string | null;
  seats: number;
  paysForTeam: boolean;
  activeClientLimit: number | null;
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
  hasBillingAccount: boolean;
  trialDays: number;
  features: Feature[];
};

/** Client view of the user's billing state (from /api/billing/status). */
export function useBilling(): { data: BillingStatus | null; loading: boolean; reload: () => void } {
  const [data, setData] = React.useState<BillingStatus | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    let alive = true;
    fetch("/api/billing/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && setData(j))
      .catch(() => alive && setData(null))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [tick]);
  return { data, loading, reload: () => setTick((t) => t + 1) };
}

/** POST to a billing endpoint and follow the returned Stripe URL. */
export async function goToStripe(path: "/api/billing/checkout" | "/api/billing/portal", body?: unknown): Promise<string | null> {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
  if (r.ok && j.url) {
    window.location.assign(j.url);
    return null;
  }
  return j.error ?? "Something went wrong.";
}

/** Change the paying owner's Team/Brokerage seat count. Returns an error message or null. */
export async function changeSeats(seats: number): Promise<string | null> {
  const r = await fetch("/api/billing/seats", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ seats }),
  });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  return r.ok ? null : (j.error ?? "Something went wrong.");
}
