"use client";

import type { Contact } from "@/domain/contacts";
import * as React from "react";
import type { Property } from "@/domain/property";
import type { UserPreferences } from "@/domain/profile";
import type { RealtorProfile, MlsConnection } from "@/domain/realtor";
import type { SavedSearch } from "@/domain/search";
import { emptyReview, sanitizeReview, type ReviewState } from "@/domain/activity";
import type { VerificationEntry } from "@/domain/verification";
import type { Workspace } from "@/domain/workspace";

/**
 * Client-side user state for the credential-free demo: role, saved homes,
 * feedback, compare tray, editable preferences, manually-entered properties,
 * the realtor profile, MLS connection metadata, saved searches, and shared
 * client–realtor workspaces. Backed by a tiny external store and persisted to
 * localStorage. This is the seam Supabase-backed persistence replaces (same
 * shape, server-synced).
 *
 * SECURITY: no secrets are ever kept here. MLS connections store only non-secret
 * metadata (state, scope, hasServerCredentials, demo flag); credentials live
 * server-side only. Workspaces keep realtor private notes, which the client-facing
 * views read exclusively through `clientView()` so they are never shown to clients.
 */

export type Feedback = "love" | "consider" | "pass" | "dealbreaker";
export type Role = "buyer" | "realtor" | null;

type State = {
  saved: string[];
  feedback: Record<string, Feedback>;
  compare: string[];
  /** null = use the default demo buyer profile. */
  preferences: UserPreferences | null;
  /** Manually-entered properties, keyed by id. */
  properties: Record<string, Property>;
  /** null until the user picks a role in onboarding. */
  role: Role;
  realtorProfile: RealtorProfile | null;
  mlsConnections: MlsConnection[];
  savedSearches: SavedSearch[];
  workspaces: Workspace[];
  /** Hot Sheet review state — owner-scoped, synced across the user's devices. */
  hotSheetReview: ReviewState;
  /** Append-only verification log (audit trail of confirmed/reported facts). */
  verifications: VerificationEntry[];
  /** Opportunity Radar: dismissed/snoozed ids + last bucket snapshot. */
  radar: RadarState;
  /** Workspace in context: the agent's selected client, or the buyer's home space. */
  activeWorkspaceId: string | null;
  /** Demo only: which buyer-side participant this browser acts as ("buyer" or "hh:<id>"). */
  actingAs: string;
  /** Builder CSVs imported on this device (re-validated on every read). */
  builderCsv: BuilderCsv | null;
  /** CRM contacts (agent-only). */
  contacts: Contact[];
};

export type BuilderCsv = { plans: string; lots: string; compat: string; source: string; importedAt: number };

export type RadarState = {
  dismissed: Record<string, number>;
  snoozedUntil: Record<string, number>;
  snapshot: Record<string, "confirmed" | "potential" | "fail">;
};
const EMPTY_RADAR: RadarState = { dismissed: {}, snoozedUntil: {}, snapshot: {} };

function sanitizeContacts(raw: unknown): Contact[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is Contact =>
      !!c && typeof c === "object" && typeof c.id === "string" && typeof c.name === "string" && Array.isArray(c.emails) && Array.isArray(c.phones) && Array.isArray(c.tags) && Array.isArray(c.activity) && !!c.consent && typeof c.createdAt === "number")
    .slice(0, 20000);
}

function sanitizeVerifications(raw: unknown): VerificationEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is VerificationEntry =>
      !!e && typeof e === "object" && typeof e.id === "string" && typeof e.propertyId === "string" && typeof e.field === "string" && typeof e.at === "number" && ["string", "number", "boolean"].includes(typeof e.value))
    .slice(-2000);
}
function sanitizeRadar(raw: unknown): RadarState {
  if (!raw || typeof raw !== "object") return EMPTY_RADAR;
  const o = raw as Partial<RadarState>;
  const nums = (v: unknown) => (v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, n]) => typeof n === "number")) : {});
  const snap = o.snapshot && typeof o.snapshot === "object"
    ? Object.fromEntries(Object.entries(o.snapshot).filter(([, b]) => b === "confirmed" || b === "potential" || b === "fail"))
    : {};
  return { dismissed: nums(o.dismissed), snoozedUntil: nums(o.snoozedUntil), snapshot: snap as RadarState["snapshot"] };
}

const KEY = "vastu-ready:user-state:v2";
const MAX_COMPARE = 4;
const EMPTY: State = {
  saved: [],
  feedback: {},
  compare: [],
  preferences: null,
  properties: {},
  role: null,
  realtorProfile: null,
  mlsConnections: [],
  savedSearches: [],
  workspaces: [],
  hotSheetReview: emptyReview(),
  verifications: [],
  radar: EMPTY_RADAR,
  activeWorkspaceId: null,
  actingAs: "buyer",
  builderCsv: null,
  contacts: [],
};
/** Floor-plan data URLs above this size aren't persisted (localStorage quota). */
const MAX_PERSIST_FLOORPLAN = 1_200_000;

// --- External store ----------------------------------------------------------

let state: State = EMPTY;
let hydrated = false;
const listeners = new Set<() => void>();

function persist() {
  try {
    // Strip oversized floor-plan data URLs before persisting (quota safety);
    // they stay in memory for the session.
    const props: Record<string, Property> = {};
    for (const [id, p] of Object.entries(state.properties)) {
      props[id] =
        p.floorPlanDataUrl && p.floorPlanDataUrl.length > MAX_PERSIST_FLOORPLAN
          ? { ...p, floorPlanDataUrl: null }
          : p;
    }
    window.localStorage.setItem(KEY, JSON.stringify({ ...state, properties: props }));
  } catch {
    /* storage unavailable or over quota — demo still works in-memory */
  }
}

function hydrateOnce() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<State>;
      state = {
        saved: Array.isArray(parsed.saved) ? parsed.saved : [],
        feedback: parsed.feedback && typeof parsed.feedback === "object" ? parsed.feedback : {},
        compare: Array.isArray(parsed.compare) ? parsed.compare : [],
        preferences: parsed.preferences ?? null,
        properties: parsed.properties && typeof parsed.properties === "object" ? parsed.properties : {},
        role: parsed.role === "buyer" || parsed.role === "realtor" ? parsed.role : null,
        realtorProfile: parsed.realtorProfile ?? null,
        mlsConnections: Array.isArray(parsed.mlsConnections) ? parsed.mlsConnections : [],
        savedSearches: Array.isArray(parsed.savedSearches) ? parsed.savedSearches : [],
        workspaces: Array.isArray(parsed.workspaces) ? parsed.workspaces : [],
        hotSheetReview: sanitizeReview(parsed.hotSheetReview),
        verifications: sanitizeVerifications(parsed.verifications),
        radar: sanitizeRadar(parsed.radar),
        activeWorkspaceId: typeof parsed.activeWorkspaceId === "string" ? parsed.activeWorkspaceId : null,
        builderCsv:
          parsed.builderCsv && typeof parsed.builderCsv.plans === "string" && typeof parsed.builderCsv.lots === "string"
            ? { plans: parsed.builderCsv.plans, lots: parsed.builderCsv.lots, compat: String(parsed.builderCsv.compat ?? ""), source: String(parsed.builderCsv.source ?? "Builder CSV").slice(0, 200), importedAt: Number(parsed.builderCsv.importedAt) || 0 }
            : null,
        contacts: sanitizeContacts(parsed.contacts),
        actingAs: typeof parsed.actingAs === "string" && /^(buyer|hh:[\w-]{1,80})$/.test(parsed.actingAs) ? parsed.actingAs : "buyer",
      };
    }
  } catch {
    /* ignore malformed storage */
  }
}

function setState(next: State) {
  state = next;
  persist();
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  hydrateOnce();
  // Re-sync if the store changed in another tab.
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      hydrated = false;
      hydrateOnce();
      listeners.forEach((l) => l());
    }
  };
  listeners.add(cb);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

const getSnapshot = () => state;
const getServerSnapshot = () => EMPTY;

/** True once localStorage has been read on the client (for avoiding flashes). */
export function useHydrated(): boolean {
  return React.useSyncExternalStore(
    subscribe,
    () => hydrated,
    () => false,
  );
}

// --- Actions (stable) --------------------------------------------------------

const actions = {
  toggleSaved: (id: string) =>
    setState({
      ...state,
      saved: state.saved.includes(id) ? state.saved.filter((x) => x !== id) : [...state.saved, id],
    }),
  setFeedback: (id: string, f: Feedback) =>
    setState({ ...state, feedback: { ...state.feedback, [id]: f } }),
  clearFeedback: (id: string) => {
    const next = { ...state.feedback };
    delete next[id];
    setState({ ...state, feedback: next });
  },
  toggleCompare: (id: string) => {
    if (state.compare.includes(id)) {
      setState({ ...state, compare: state.compare.filter((x) => x !== id) });
    } else if (state.compare.length < MAX_COMPARE) {
      setState({ ...state, compare: [...state.compare, id] });
    }
  },
  clearCompare: () => setState({ ...state, compare: [] }),
  setPreferences: (prefs: UserPreferences) => setState({ ...state, preferences: prefs }),
  resetPreferences: () => setState({ ...state, preferences: null }),
  upsertProperty: (p: Property) =>
    setState({ ...state, properties: { ...state.properties, [p.id]: p } }),
  removeProperty: (id: string) => {
    const next = { ...state.properties };
    delete next[id];
    setState({
      ...state,
      properties: next,
      saved: state.saved.filter((x) => x !== id),
      compare: state.compare.filter((x) => x !== id),
    });
  },
  // --- Role + realtor ---
  setRole: (role: Role) => setState({ ...state, role }),
  setRealtorProfile: (realtorProfile: RealtorProfile | null) => setState({ ...state, realtorProfile }),
  // --- MLS connections (metadata only; no secrets) ---
  upsertConnection: (c: MlsConnection) =>
    setState({
      ...state,
      mlsConnections: [...state.mlsConnections.filter((x) => x.id !== c.id), c],
    }),
  removeConnection: (id: string) =>
    setState({ ...state, mlsConnections: state.mlsConnections.filter((x) => x.id !== id) }),
  // --- Saved searches ---
  upsertSavedSearch: (s: SavedSearch) =>
    setState({
      ...state,
      savedSearches: [...state.savedSearches.filter((x) => x.id !== s.id), s],
    }),
  removeSavedSearch: (id: string) =>
    setState({ ...state, savedSearches: state.savedSearches.filter((x) => x.id !== id) }),
  // --- Shared workspaces ---
  upsertWorkspace: (w: Workspace) =>
    setState({
      ...state,
      workspaces: [...state.workspaces.filter((x) => x.id !== w.id), w],
    }),
  removeWorkspace: (id: string) =>
    setState({ ...state, workspaces: state.workspaces.filter((x) => x.id !== id) }),
  /** Functional update against the latest stored copy (safe for rapid successive actions). */
  updateWorkspace: (id: string, fn: (w: Workspace) => Workspace) => {
    const cur = state.workspaces.find((x) => x.id === id);
    if (!cur) return;
    const next = fn(cur);
    setState({ ...state, workspaces: state.workspaces.map((x) => (x.id === id ? next : x)) });
  },
  setActiveWorkspace: (activeWorkspaceId: string | null) => setState({ ...state, activeWorkspaceId }),
  setActingAs: (actingAs: string) => setState({ ...state, actingAs }),
  setBuilderCsv: (builderCsv: BuilderCsv | null) => setState({ ...state, builderCsv }),
  upsertContacts: (cs: Contact[]) => {
    const byId = new Map(state.contacts.map((c) => [c.id, c]));
    for (const c of cs) byId.set(c.id, c);
    setState({ ...state, contacts: [...byId.values()] });
  },
  removeContacts: (ids: string[]) => {
    const drop = new Set(ids);
    setState({ ...state, contacts: state.contacts.filter((c) => !drop.has(c.id)) });
  },
  // --- Hot Sheet review state (functional update keeps concurrent edits safe) ---
  updateReview: (fn: (r: ReviewState) => ReviewState) => setState({ ...state, hotSheetReview: fn(state.hotSheetReview) }),
  // --- Verification (append-only) ---
  addVerification: (e: VerificationEntry) => setState({ ...state, verifications: [...state.verifications, e].slice(-2000) }),
  // --- Opportunity Radar ---
  updateRadar: (fn: (r: RadarState) => RadarState) => setState({ ...state, radar: fn(state.radar) }),
  /** Replace the provided fields with remotely-loaded state (cross-device sync). */
  mergeRemote: (partial: Partial<State>) =>
    setState({
      ...state,
      ...partial,
      ...(partial.hotSheetReview ? { hotSheetReview: sanitizeReview(partial.hotSheetReview) } : {}),
      ...(partial.verifications ? { verifications: sanitizeVerifications(partial.verifications) } : {}),
      ...(partial.radar ? { radar: sanitizeRadar(partial.radar) } : {}),
      ...(partial.contacts ? { contacts: sanitizeContacts(partial.contacts) } : {}),
    }),
};

export type UserState = State & typeof actions & {
  isSaved: (id: string) => boolean;
  inCompare: (id: string) => boolean;
};

export function useUserState(): UserState {
  const snap = React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return React.useMemo(
    () => ({
      ...snap,
      ...actions,
      isSaved: (id: string) => snap.saved.includes(id),
      inCompare: (id: string) => snap.compare.includes(id),
    }),
    [snap],
  );
}

/** No longer required, kept as a no-op wrapper for layout composition. */
export function UserStateProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export const COMPARE_LIMIT = MAX_COMPARE;
