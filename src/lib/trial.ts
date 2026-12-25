"use client";

import * as React from "react";

/**
 * Agent trial: a no-sign-up look at the agent side with fictional sample clients.
 * Trial UI state lives in this browser only (localStorage), like the rest of the demo.
 */

const KEY = "vr-agent-trial";

export type TrialState = {
  on: boolean;
  /** Guide steps the visitor ticked off. */
  done: string[];
  /** Guide card collapsed on the dashboard. */
  guideHidden: boolean;
  /** Full step list open (default: compact bar). */
  guideExpanded?: boolean;
};

const OFF: TrialState = { on: false, done: [], guideHidden: false };
const listeners = new Set<() => void>();
let cache: TrialState | null = null;

function read(): TrialState {
  if (cache) return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    const p = raw ? (JSON.parse(raw) as Partial<TrialState>) : null;
    cache = p ? { on: !!p.on, done: Array.isArray(p.done) ? p.done.filter((x) => typeof x === "string") : [], guideHidden: !!p.guideHidden, guideExpanded: !!p.guideExpanded } : OFF;
  } catch {
    cache = OFF;
  }
  return cache;
}

export function setTrial(next: Partial<TrialState>) {
  cache = { ...read(), ...next };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Private mode etc.: keep it in memory for this visit.
  }
  listeners.forEach((l) => l());
}

export function markTrialStep(id: string) {
  const s = read();
  if (!s.on || s.done.includes(id)) return;
  setTrial({ done: [...s.done, id] });
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useTrial(): TrialState {
  return React.useSyncExternalStore(subscribe, read, () => OFF);
}

/** Where trial feedback goes: an address set at deploy time, or none (reply to the sender). */
export const FEEDBACK_EMAIL: string | null = process.env.NEXT_PUBLIC_FEEDBACK_EMAIL?.trim() || null;

export function feedbackHref(context: string): string | null {
  if (!FEEDBACK_EMAIL) return null;
  const subject = encodeURIComponent("Revasa trial feedback");
  const body = encodeURIComponent(
    `What I liked:\n\n\nWhat was confusing or missing:\n\n\nWould I pay for this? Which plan?\n\n\n(Sent from: ${context})`,
  );
  return `mailto:${FEEDBACK_EMAIL}?subject=${subject}&body=${body}`;
}

export const TRIAL_STEPS: { id: string; title: string; body: string; href: string }[] = [
  {
    id: "clients",
    title: "Open a client's shared workspace",
    body: "The Chen household commented on a home and asked for a Saturday tour. Reply, rate the home, or confirm a showing.",
    href: "/clients",
  },
  {
    id: "searches",
    title: "See confirmed vs. needs-checking matches",
    body: "Open a client's saved search. Homes that clearly fit are kept apart from homes where a detail is still unknown.",
    href: "/searches",
  },
  {
    id: "verify",
    title: "Get questions for the listing agent",
    body: "The Verify queue lists the exact details to confirm, and copies the questions for you.",
    href: "/verify",
  },
  {
    id: "hot-sheet",
    title: "Check the Hot Sheet",
    body: "Truly new listings are kept apart from price changes and edits, with which clients each one fits.",
    href: "/hot-sheet",
  },
  {
    id: "analyze",
    title: "Analyze a real address",
    body: "Type any Triangle address to see county facts and an estimated facing direction (Vastu is optional).",
    href: "/analyze",
  },
];
