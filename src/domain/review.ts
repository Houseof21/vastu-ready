import type { Workspace } from "./workspace";
import type { Decision, Rating } from "./shared-workspace";
import { inTab } from "./shared-workspace";
import type { PassReason } from "./feedback";

/**
 * "Review new homes": one home per screen, fast decisions. Pure and deterministic.
 *
 * - The queue is captured when a session starts and never reorders while you work;
 *   homes added later are counted separately ("2 new since you started").
 * - Progress only moves when the person acts (or explicitly skips); a card merely
 *   being shown never counts as reviewed.
 * - Every action records what it replaced, so Undo restores the exact prior state.
 */

export type ReviewAction = "pass" | "maybe" | "shortlist" | "see" | "skip";

/** Maps review buttons onto the workspace's existing per-person decisions. */
export const REVIEW_DECISION: Record<Exclude<ReviewAction, "see" | "skip">, Decision> = {
  pass: "pass",
  maybe: "interested",
  shortlist: "shortlist",
};

export const REVIEW_LABEL: Record<ReviewAction, string> = {
  pass: "Pass",
  maybe: "Maybe",
  shortlist: "Shortlist",
  see: "Want to see it",
  skip: "Skip for now",
};

export type ReviewStep = {
  propertyId: string;
  action: ReviewAction;
  /** What this person's decision/rating were before the action (for Undo). */
  prevDecision: Decision | null;
  prevReasons: PassReason[];
  prevRating: Rating | null;
  /** Set when "Want to see it" created a tour request, so Undo can withdraw it. */
  tourRequested?: boolean;
  at: number;
};

export type ReviewSession = {
  workspaceId: string;
  participantId: string;
  startedAt: number;
  /** Stable order captured at start. */
  queue: string[];
  /** Index of the current card. */
  pos: number;
  history: ReviewStep[];
};

/**
 * Homes waiting on this person's decision: on the workspace, not archived, and no
 * decision yet from them (a rating alone isn't a decision). Newest shared first.
 */
export function reviewCandidates(ws: Workspace, pid: string): string[] {
  return ws.sharedHomes
    // Same scope as the "Active homes" tab: nothing passed/archived is counted.
    .filter((h) => !h.archivedAt && !h.decisions?.[pid] && inTab(ws, h, pid, "all"))
    .sort((a, b) => b.at - a.at || a.propertyId.localeCompare(b.propertyId))
    .map((h) => h.propertyId);
}

export function startSession(ws: Workspace, pid: string, now: number): ReviewSession {
  return { workspaceId: ws.id, participantId: pid, startedAt: now, queue: reviewCandidates(ws, pid), pos: 0, history: [] };
}

/** Keep a saved session only if it belongs to this workspace/person and still fits it. */
export function resumeSession(saved: unknown, ws: Workspace, pid: string, now: number): ReviewSession {
  const s = saved as Partial<ReviewSession> | null;
  const homeIds = new Set(ws.sharedHomes.map((h) => h.propertyId));
  if (
    !s ||
    s.workspaceId !== ws.id ||
    s.participantId !== pid ||
    !Array.isArray(s.queue) ||
    !Array.isArray(s.history) ||
    typeof s.pos !== "number"
  ) {
    return startSession(ws, pid, now);
  }
  // Drop homes that were removed from the workspace; keep the rest in their original order.
  const queue = s.queue.filter((id) => typeof id === "string" && homeIds.has(id));
  const removedBefore = s.queue.slice(0, s.pos).filter((id) => !homeIds.has(id)).length;
  const pos = Math.min(Math.max(0, s.pos - removedBefore), queue.length);
  const history = s.history.filter((h) => h && homeIds.has(h.propertyId));
  return { workspaceId: ws.id, participantId: pid, startedAt: Number(s.startedAt) || now, queue, pos, history };
}

export const currentId = (s: ReviewSession): string | null => s.queue[s.pos] ?? null;

export function progress(s: ReviewSession): { done: number; total: number; remaining: number; caughtUp: boolean } {
  const total = s.queue.length;
  const done = Math.min(s.pos, total);
  return { done, total, remaining: total - done, caughtUp: done >= total };
}

/** Homes that need this person's decision but arrived after the session started. */
export function newSinceStart(s: ReviewSession, ws: Workspace): string[] {
  const inQueue = new Set(s.queue);
  return reviewCandidates(ws, s.participantId).filter((id) => !inQueue.has(id));
}

/** Append newly arrived homes to the end of the queue (only when the person asks). */
export function includeNew(s: ReviewSession, ws: Workspace): ReviewSession {
  const extra = newSinceStart(s, ws);
  return extra.length ? { ...s, queue: [...s.queue, ...extra] } : s;
}

/** Record an action on the current card and move on. */
export function record(s: ReviewSession, step: Omit<ReviewStep, "propertyId">): ReviewSession {
  const id = currentId(s);
  if (!id) return s;
  return { ...s, pos: s.pos + 1, history: [...s.history, { ...step, propertyId: id }] };
}

/** Step back one card (without undoing anything). */
export function back(s: ReviewSession): ReviewSession {
  return s.pos > 0 ? { ...s, pos: s.pos - 1 } : s;
}

/** The last action that Undo would reverse, if any. */
export const lastStep = (s: ReviewSession): ReviewStep | null => s.history.at(-1) ?? null;

/** Pop the last action and return to its card. The caller restores the prior state. */
export function undo(s: ReviewSession): { session: ReviewSession; step: ReviewStep | null } {
  const step = lastStep(s);
  if (!step) return { session: s, step: null };
  const idx = s.queue.indexOf(step.propertyId);
  return { session: { ...s, history: s.history.slice(0, -1), pos: idx >= 0 ? idx : Math.max(0, s.pos - 1) }, step };
}

export const sessionKey = (workspaceId: string, pid: string) => `vr-review:${workspaceId}:${pid}`;
