/**
 * Shared Home-Shopping Workspace (design spec §5A).
 *
 * One permission-scoped space where buyers and their agent add homes, rate them,
 * decide (interested / shortlist / pass), request or schedule tours and talk about
 * each listing in its own thread — instead of emailing links back and forth.
 *
 * Rules this module enforces (pure functions, no I/O; tested in shared-workspace.test.ts):
 * - Ratings and decisions are per participant. Nothing aggregates them into one
 *   score, so disagreements stay visible.
 * - "Tour requested" is never "scheduled". Only the agent schedules, and only with a
 *   real date/time that someone confirmed. Every tour change is kept in its history.
 * - Pass is per person and can be undone; it never removes the home for co-buyers.
 * - Adding a home already in the workspace opens the existing one (no duplicates).
 * - External links are stored as a reference only. Nothing is fetched or scraped;
 *   address and facts are what the user typed.
 * - Notifications are derived from events by other participants, read state is per
 *   participant, and rating/decision edits replace their earlier event instead of
 *   creating new ones (no notification spam).
 * - The agent's private assessment lives in `privateAssessments`, which
 *   `clientView` strips. It is never part of the shared thread.
 */
import type { PassReason } from "./feedback";
import type { SharedHome, Tour, Workspace, WorkspaceComment } from "./workspace";

export const WORKSPACE_MODEL_VERSION = 2;

// ---------------------------------------------------------------------------
// Participants
// ---------------------------------------------------------------------------

export type ParticipantRole = "agent" | "buyer";
export type Participant = { id: string; name: string; role: ParticipantRole };

export const AGENT_ID = "agent";
export const PRIMARY_BUYER_ID = "buyer";

/** Agent first, then the buyer side (household members when known, else the client). */
export function participantsOf(ws: Workspace): Participant[] {
  if (ws.participants?.length) return ws.participants;
  const agent: Participant = { id: AGENT_ID, name: ws.realtorName || "Agent", role: "agent" };
  const members = ws.household?.members ?? [];
  if (members.length > 0) {
    return [agent, ...members.map((m, i) => ({ id: i === 0 ? PRIMARY_BUYER_ID : `hh:${m.id}`, name: m.name, role: "buyer" as const }))];
  }
  return [agent, { id: PRIMARY_BUYER_ID, name: ws.clientName || "Buyer", role: "buyer" }];
}

export function participant(ws: Workspace, id: string): Participant | undefined {
  return participantsOf(ws).find((p) => p.id === id);
}

export const isAgent = (id: string) => id === AGENT_ID;
export const buyerIds = (ws: Workspace) => participantsOf(ws).filter((p) => p.role === "buyer").map((p) => p.id);

// ---------------------------------------------------------------------------
// Model (stored on SharedHome / Workspace as optional fields — see workspace.ts)
// ---------------------------------------------------------------------------

export type Decision = "interested" | "shortlist" | "pass";
export const DECISION_LABEL: Record<Decision, string> = {
  interested: "Interested",
  shortlist: "Shortlisted",
  pass: "Passed",
};

export type Rating = 1 | 2 | 3 | 4 | 5;
export const RATING_LABEL: Record<Rating, string> = {
  1: "1 of 5 — not for us",
  2: "2 of 5 — unlikely",
  3: "3 of 5 — maybe",
  4: "4 of 5 — strong",
  5: "5 of 5 — love it",
};

export type HomeSource = "buyer" | "agent" | "system";
export const SOURCE_LABEL: Record<HomeSource, string> = { buyer: "Added by buyer", agent: "Added by agent", system: "Suggested match" };

/** User-provided facts for a home found outside the app. Never fetched or scraped. */
export type ExternalListing = {
  address: string;
  url?: string;
  price?: number;
  beds?: number;
  baths?: number;
  sqft?: number;
};

export type ThreadComment = {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  at: number;
  parentId?: string;
  editedAt?: number;
  deletedAt?: number;
};

export type TourStatusV2 = "requested" | "suggested" | "scheduled" | "completed" | "cancelled";
export const TOUR_STATUS_V2_LABEL: Record<TourStatusV2, string> = {
  requested: "Tour requested",
  suggested: "Agent suggests a tour",
  scheduled: "Scheduled",
  completed: "Toured",
  cancelled: "Cancelled",
};
export type TourHistoryEntry = { at: number; byId: string; to: TourStatusV2; scheduledFor?: string; note?: string };

export type EventType =
  | "home_added"
  | "rated"
  | "decided"
  | "commented"
  | "replied"
  | "tour_requested"
  | "tour_suggested"
  | "tour_scheduled"
  | "tour_rescheduled"
  | "tour_cancelled"
  | "tour_completed"
  | "archived"
  | "restored";

/** Ids only — no listing details or message bodies — so payloads carry nothing sensitive. */
export type WorkspaceEvent = { id: string; type: EventType; actorId: string; propertyId?: string; refId?: string; at: number };

export type ReadState = { all?: number; homes?: Record<string, number> };
export type NotifyPrefs = { email: boolean; muted: string[] };
export const DEFAULT_NOTIFY_PREFS: NotifyPrefs = { email: false, muted: [] };

export type PrivateAssessment = { rating?: Rating; note?: string; at: number };

// ---------------------------------------------------------------------------
// Normalisation (legacy → v2). Idempotent. Creates no events, so old data never
// produces notifications nobody triggered.
// ---------------------------------------------------------------------------

const LEGACY_DECISION: Record<string, Decision> = { love: "shortlist", like: "interested", pass: "pass" };

export function normalizeWorkspace(ws: Workspace): Workspace {
  if (ws.modelVersion === WORKSPACE_MODEL_VERSION) return ws;
  const sharedHomes = ws.sharedHomes.map((h): SharedHome => {
    const decisions: Record<string, Decision> = { ...(h.decisions ?? {}) };
    const reasons: Record<string, PassReason[]> = { ...(h.reasons ?? {}) };
    for (const [actor, r] of Object.entries(h.reactions ?? {})) {
      const pid = actor === "realtor" ? AGENT_ID : PRIMARY_BUYER_ID;
      if (r && !decisions[pid]) decisions[pid] = LEGACY_DECISION[r];
      const rs = h.passReasons?.[actor as "realtor" | "client"];
      if (rs?.length && !reasons[pid]) reasons[pid] = rs;
    }
    const thread: ThreadComment[] =
      h.thread ??
      h.comments.map((c: WorkspaceComment) => ({
        id: c.id,
        authorId: c.by === "realtor" ? AGENT_ID : PRIMARY_BUYER_ID,
        authorName: c.authorName,
        text: c.text,
        at: c.at,
      }));
    const lastAt = Math.max(h.at, ...thread.map((c) => c.at));
    return {
      ...h,
      source: h.source ?? (h.addedBy === "realtor" ? "agent" : "buyer"),
      addedById: h.addedById ?? (h.addedBy === "realtor" ? AGENT_ID : PRIMARY_BUYER_ID),
      decisions,
      reasons,
      ratings: h.ratings ?? {},
      thread,
      lastActivityAt: h.lastActivityAt ?? lastAt,
    };
  });
  const tours = ws.tours.map((t): Tour => {
    if (t.v2Status) return t;
    const legacy = t.status as string;
    const by = t.by === "realtor" ? AGENT_ID : PRIMARY_BUYER_ID;
    const v2Status: TourStatusV2 =
      legacy === "confirmed" ? "scheduled" : legacy === "completed" ? "completed" : by === AGENT_ID ? "suggested" : "requested";
    return {
      ...t,
      v2Status,
      requestedById: by,
      scheduledFor: v2Status === "scheduled" || v2Status === "completed" ? t.proposedFor : undefined,
      preferredTimes: v2Status === "requested" || v2Status === "suggested" ? t.proposedFor : undefined,
      history: [{ at: t.at, byId: by, to: v2Status }],
    };
  });
  return { ...ws, sharedHomes, tours, events: ws.events ?? [], readState: ws.readState ?? {}, modelVersion: WORKSPACE_MODEL_VERSION };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function normalizeAddress(a: string): string {
  return a
    .toLowerCase()
    .replace(/[.,#]/g, " ")
    .replace(/\b(street)\b/g, "st")
    .replace(/\b(drive)\b/g, "dr")
    .replace(/\b(road)\b/g, "rd")
    .replace(/\b(avenue)\b/g, "ave")
    .replace(/\b(lane)\b/g, "ln")
    .replace(/\b(court)\b/g, "ct")
    .replace(/\s+/g, " ")
    .trim();
}

export const externalKey = (address: string) => `ext:${normalizeAddress(address)}`;

/**
 * Only public http(s) links are kept, and only as text the user supplied (the app
 * never fetches them). Rejected: other schemes, embedded usernames/passwords, and
 * local or private-network hosts (localhost, *.local, *.internal, private/loopback IPs).
 */
export function safeExternalUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return undefined;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return undefined;
  if (u.username || u.password) return undefined;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || !host.includes(".") && !host.includes(":")) return undefined; // bare names like "localhost"
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp)$/.test(host)) return undefined;
  if (isPrivateIp(host)) return undefined;
  const out = u.toString();
  return out.length <= 1000 ? out : undefined;
}

function isPrivateIp(host: string): boolean {
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (host.includes(":")) {
    // IPv6 literal: loopback, unspecified, unique-local (fc00::/7), link-local (fe80::/10), v4-mapped.
    return host === "::1" || host === "::" || /^f[cd][0-9a-f]{0,2}:/.test(host) || /^fe[89ab][0-9a-f]?:/.test(host) || host.startsWith("::ffff:");
  }
  return false;
}

function touch(h: SharedHome, at: number): SharedHome {
  return { ...h, lastActivityAt: Math.max(h.lastActivityAt ?? h.at, at) };
}

function withHome(ws: Workspace, propertyId: string, fn: (h: SharedHome) => SharedHome): Workspace {
  return { ...ws, sharedHomes: ws.sharedHomes.map((h) => (h.propertyId === propertyId ? fn(h) : h)) };
}

/** Upsert by id: a later event with the same id replaces the earlier one. */
function logEvent(ws: Workspace, e: WorkspaceEvent): Workspace {
  const events = (ws.events ?? []).filter((x) => x.id !== e.id);
  events.push(e);
  return { ...ws, events };
}

function requireParticipant(ws: Workspace, pid: string): Participant {
  const p = participant(ws, pid);
  if (!p) throw new Error("Not a participant in this workspace");
  return p;
}

function requireHome(ws: Workspace, propertyId: string): SharedHome {
  const h = ws.sharedHomes.find((x) => x.propertyId === propertyId);
  if (!h) throw new Error("That home isn't in this workspace");
  return h;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export type AddHomeInput =
  | { kind: "catalog"; propertyId: string; note?: string; source?: HomeSource }
  | { kind: "external"; listing: ExternalListing; note?: string; matchedPropertyId?: string };

export type AddHomeResult = { ws: Workspace; propertyId: string; status: "added" | "existing" };

/**
 * Add a home. If the same listing (catalog id, or the same normalised address for a
 * home typed in by hand) is already here, nothing is duplicated and the existing
 * home is returned so the UI can open its conversation.
 */
export function addHome(ws: Workspace, pid: string, input: AddHomeInput, at: number): AddHomeResult {
  const p = requireParticipant(ws, pid);
  let propertyId: string;
  let external: ExternalListing | undefined;
  if (input.kind === "catalog") {
    propertyId = input.propertyId;
  } else {
    const address = input.listing.address.trim();
    if (address.length < 5) throw new Error("Enter the home's street address");
    external = { ...input.listing, address, url: safeExternalUrl(input.listing.url) };
    propertyId = input.matchedPropertyId ?? externalKey(address);
  }
  const dupe = ws.sharedHomes.find(
    (h) => h.propertyId === propertyId || (external && h.external && normalizeAddress(h.external.address) === normalizeAddress(external.address)),
  );
  if (dupe) return { ws, propertyId: dupe.propertyId, status: "existing" };

  const source: HomeSource = input.kind === "catalog" && input.source === "system" ? "system" : p.role === "agent" ? "agent" : "buyer";
  const home: SharedHome = {
    propertyId,
    addedBy: p.role === "agent" ? "realtor" : "client",
    addedById: pid,
    source,
    at,
    note: input.note?.trim() ? input.note.trim().slice(0, 500) : undefined,
    external: input.kind === "external" ? external : undefined,
    comments: [],
    reactions: {},
    ratings: {},
    decisions: {},
    reasons: {},
    thread: [],
    lastActivityAt: at,
  };
  let next: Workspace = { ...ws, sharedHomes: [...ws.sharedHomes, home] };
  next = logEvent(next, { id: `added:${propertyId}`, type: "home_added", actorId: pid, propertyId, at });
  return { ws: next, propertyId, status: "added" };
}

/** Set or clear (null) this participant's 1–5 rating. Edits don't create new notifications. */
export function rate(ws: Workspace, pid: string, propertyId: string, value: Rating | null, at: number): Workspace {
  requireParticipant(ws, pid);
  requireHome(ws, propertyId);
  if (value !== null && ![1, 2, 3, 4, 5].includes(value)) throw new Error("Rating must be 1–5");
  let next = withHome(ws, propertyId, (h) => {
    const ratings = { ...(h.ratings ?? {}) };
    if (value === null) delete ratings[pid];
    else ratings[pid] = value;
    return touch({ ...h, ratings }, at);
  });
  const id = `rated:${propertyId}:${pid}`;
  next = value === null ? { ...next, events: (next.events ?? []).filter((e) => e.id !== id) } : logEvent(next, { id, type: "rated", actorId: pid, propertyId, at });
  return next;
}

/** Set or clear (null = undo) this participant's decision. Reasons only apply to pass. */
export function decide(ws: Workspace, pid: string, propertyId: string, decision: Decision | null, at: number, reasons: PassReason[] = []): Workspace {
  requireParticipant(ws, pid);
  requireHome(ws, propertyId);
  let next = withHome(ws, propertyId, (h) => {
    const decisions = { ...(h.decisions ?? {}) };
    const rs = { ...(h.reasons ?? {}) };
    if (decision === null) {
      delete decisions[pid];
      delete rs[pid];
    } else {
      decisions[pid] = decision;
      if (decision === "pass" && reasons.length) rs[pid] = [...new Set(reasons)];
      else delete rs[pid];
    }
    return touch({ ...h, decisions, reasons: rs }, at);
  });
  const id = `decided:${propertyId}:${pid}`;
  next = decision === null ? { ...next, events: (next.events ?? []).filter((e) => e.id !== id) } : logEvent(next, { id, type: "decided", actorId: pid, propertyId, at });
  return next;
}

export function addComment(ws: Workspace, pid: string, propertyId: string, text: string, at: number, id: string, parentId?: string): Workspace {
  const p = requireParticipant(ws, pid);
  const h = requireHome(ws, propertyId);
  const body = text.trim();
  if (!body) throw new Error("Write a message first");
  if (body.length > 2000) throw new Error("Keep messages under 2,000 characters");
  if (parentId && !(h.thread ?? []).some((c) => c.id === parentId)) throw new Error("That message no longer exists");
  const c: ThreadComment = { id, authorId: pid, authorName: p.name, text: body, at, parentId };
  const next = withHome(ws, propertyId, (x) => touch({ ...x, thread: [...(x.thread ?? []), c] }, at));
  return logEvent(next, { id: `comment:${id}`, type: parentId ? "replied" : "commented", actorId: pid, propertyId, refId: id, at });
}

/** Only the author may edit or delete their own message. Deleted messages leave a marker. */
export function editComment(ws: Workspace, pid: string, propertyId: string, commentId: string, text: string, at: number): Workspace {
  const h = requireHome(ws, propertyId);
  const c = (h.thread ?? []).find((x) => x.id === commentId);
  if (!c || c.deletedAt) throw new Error("That message no longer exists");
  if (c.authorId !== pid) throw new Error("You can only edit your own messages");
  const body = text.trim();
  if (!body || body.length > 2000) throw new Error("Messages must be 1–2,000 characters");
  return withHome(ws, propertyId, (x) => ({ ...x, thread: (x.thread ?? []).map((m) => (m.id === commentId ? { ...m, text: body, editedAt: at } : m)) }));
}

export function deleteComment(ws: Workspace, pid: string, propertyId: string, commentId: string, at: number): Workspace {
  const h = requireHome(ws, propertyId);
  const c = (h.thread ?? []).find((x) => x.id === commentId);
  if (!c || c.deletedAt) throw new Error("That message no longer exists");
  if (c.authorId !== pid) throw new Error("You can only delete your own messages");
  const next = withHome(ws, propertyId, (x) => ({ ...x, thread: (x.thread ?? []).map((m) => (m.id === commentId ? { ...m, text: "", deletedAt: at } : m)) }));
  return { ...next, events: (next.events ?? []).filter((e) => e.id !== `comment:${commentId}`) };
}

/**
 * Buyers request a tour; the agent suggests one. Neither is a booking. `preferredTimes`
 * is free text from the requester ("Sat morning"), not a confirmed appointment.
 */
export function requestTour(ws: Workspace, pid: string, propertyId: string, at: number, id: string, preferredTimes?: string): Workspace {
  const p = requireParticipant(ws, pid);
  requireHome(ws, propertyId);
  const open = ws.tours.find((t) => t.propertyId === propertyId && t.v2Status && ["requested", "suggested", "scheduled"].includes(t.v2Status));
  if (open) throw new Error(open.v2Status === "scheduled" ? "A tour is already scheduled for this home" : "A tour request is already open for this home");
  const status: TourStatusV2 = p.role === "agent" ? "suggested" : "requested";
  const tour: Tour = {
    id,
    propertyId,
    by: p.role === "agent" ? "realtor" : "client",
    proposedFor: "",
    status: "proposed",
    at,
    v2Status: status,
    requestedById: pid,
    preferredTimes: preferredTimes?.trim().slice(0, 200) || undefined,
    history: [{ at, byId: pid, to: status, note: preferredTimes?.trim() || undefined }],
  };
  let next: Workspace = { ...ws, tours: [...ws.tours, tour] };
  next = withHome(next, propertyId, (h) => touch(h, at));
  return logEvent(next, { id: `tour:${id}:${status}`, type: status === "suggested" ? "tour_suggested" : "tour_requested", actorId: pid, propertyId, refId: id, at });
}

/** ISO local date-time "YYYY-MM-DDTHH:MM" (seconds/offset optional). */
const ISO_DT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/;

function updateTour(ws: Workspace, tourId: string, fn: (t: Tour) => Tour): Workspace {
  return { ...ws, tours: ws.tours.map((t) => (t.id === tourId ? fn(t) : t)) };
}

/**
 * Only the agent schedules, after confirming the appointment with the listing side
 * (manually or through an authorized showing service). A real date/time is required.
 */
export function scheduleTour(ws: Workspace, pid: string, tourId: string, scheduledFor: string, at: number, note?: string): Workspace {
  if (!isAgent(pid)) throw new Error("Only the agent can confirm a tour time");
  const t = ws.tours.find((x) => x.id === tourId);
  if (!t) throw new Error("Tour not found");
  if (!ISO_DT.test(scheduledFor)) throw new Error("Enter the confirmed date and time");
  if (t.v2Status === "cancelled" || t.v2Status === "completed") throw new Error("This tour is closed");
  const rescheduled = t.v2Status === "scheduled";
  const entry: TourHistoryEntry = { at, byId: pid, to: "scheduled", scheduledFor, note: note?.trim() || undefined };
  let next = updateTour(ws, tourId, (x) => ({ ...x, v2Status: "scheduled", status: "confirmed", scheduledFor, proposedFor: scheduledFor, history: [...(x.history ?? []), entry] }));
  next = withHome(next, t.propertyId, (h) => touch(h, at));
  return logEvent(next, { id: `tour:${tourId}:scheduled:${scheduledFor}`, type: rescheduled ? "tour_rescheduled" : "tour_scheduled", actorId: pid, propertyId: t.propertyId, refId: tourId, at });
}

/** Any participant can cancel an open request or appointment; the reason is kept in history. */
export function cancelTour(ws: Workspace, pid: string, tourId: string, at: number, note?: string): Workspace {
  requireParticipant(ws, pid);
  const t = ws.tours.find((x) => x.id === tourId);
  if (!t) throw new Error("Tour not found");
  if (t.v2Status === "cancelled" || t.v2Status === "completed") throw new Error("This tour is closed");
  let next = updateTour(ws, tourId, (x) => ({ ...x, v2Status: "cancelled", history: [...(x.history ?? []), { at, byId: pid, to: "cancelled", note: note?.trim() || undefined }] }));
  next = withHome(next, t.propertyId, (h) => touch(h, at));
  return logEvent(next, { id: `tour:${tourId}:cancelled`, type: "tour_cancelled", actorId: pid, propertyId: t.propertyId, refId: tourId, at });
}

export function completeTour(ws: Workspace, pid: string, tourId: string, at: number): Workspace {
  if (!isAgent(pid)) throw new Error("Only the agent can mark a tour as done");
  const t = ws.tours.find((x) => x.id === tourId);
  if (!t || t.v2Status !== "scheduled") throw new Error("Only a scheduled tour can be marked as done");
  const next = updateTour(ws, tourId, (x) => ({ ...x, v2Status: "completed", status: "completed", history: [...(x.history ?? []), { at, byId: pid, to: "completed" }] }));
  return logEvent(next, { id: `tour:${tourId}:completed`, type: "tour_completed", actorId: pid, propertyId: t.propertyId, refId: tourId, at });
}

/** Archive hides a home for everyone, so only the agent can do it; history is kept and it can be restored. */
export function archiveHome(ws: Workspace, pid: string, propertyId: string, archived: boolean, at: number): Workspace {
  if (!isAgent(pid)) throw new Error("Only the agent can archive homes — use Pass to hide it just for you");
  requireHome(ws, propertyId);
  const next = withHome(ws, propertyId, (h) => touch({ ...h, archivedAt: archived ? at : undefined }, at));
  return logEvent(next, { id: `archive:${propertyId}`, type: archived ? "archived" : "restored", actorId: pid, propertyId, at });
}

export function setPrivateAssessment(ws: Workspace, pid: string, propertyId: string, a: { rating?: Rating; note?: string }, at: number): Workspace {
  if (!isAgent(pid)) throw new Error("Private assessments are agent-only");
  requireHome(ws, propertyId);
  return { ...ws, privateAssessments: { ...(ws.privateAssessments ?? {}), [propertyId]: { rating: a.rating, note: a.note?.trim().slice(0, 2000) || undefined, at } } };
}

// ---------------------------------------------------------------------------
// Read state & notifications
// ---------------------------------------------------------------------------

export function markRead(ws: Workspace, pid: string, scope: string | "all", at: number): Workspace {
  const rs: ReadState = { ...(ws.readState?.[pid] ?? {}) };
  if (scope === "all") rs.all = Math.max(rs.all ?? 0, at);
  else rs.homes = { ...(rs.homes ?? {}), [scope]: Math.max(rs.homes?.[scope] ?? 0, at) };
  return { ...ws, readState: { ...(ws.readState ?? {}), [pid]: rs } };
}

export function setNotifyPrefs(ws: Workspace, pid: string, prefs: Partial<NotifyPrefs>): Workspace {
  const cur = ws.notifyPrefs?.[pid] ?? DEFAULT_NOTIFY_PREFS;
  return { ...ws, notifyPrefs: { ...(ws.notifyPrefs ?? {}), [pid]: { ...cur, ...prefs } } };
}

function readCursor(ws: Workspace, pid: string, propertyId?: string): number {
  const rs = ws.readState?.[pid];
  return Math.max(rs?.all ?? 0, propertyId ? rs?.homes?.[propertyId] ?? 0 : 0);
}

/** Events by someone else, newer than this participant's read cursor, excluding muted homes. */
export function unreadEvents(ws: Workspace, pid: string): WorkspaceEvent[] {
  const muted = new Set(ws.notifyPrefs?.[pid]?.muted ?? []);
  return (ws.events ?? []).filter(
    (e) => e.actorId !== pid && !(e.propertyId && muted.has(e.propertyId)) && e.at > readCursor(ws, pid, e.propertyId),
  );
}

export function unreadCounts(ws: Workspace, pid: string): { total: number; byHome: Record<string, number> } {
  const byHome: Record<string, number> = {};
  const evs = unreadEvents(ws, pid);
  for (const e of evs) if (e.propertyId) byHome[e.propertyId] = (byHome[e.propertyId] ?? 0) + 1;
  return { total: evs.length, byHome };
}

export type Notification = WorkspaceEvent & { unread: boolean; actorName: string; message: string };

export function describeEvent(e: WorkspaceEvent, actorName: string, ws: Workspace): string {
  const h = e.propertyId ? ws.sharedHomes.find((x) => x.propertyId === e.propertyId) : undefined;
  switch (e.type) {
    case "home_added":
      return `${actorName} added a home`;
    case "rated": {
      const r = h?.ratings?.[e.actorId];
      return r ? `${actorName} rated a home ${r} of 5` : `${actorName} rated a home`;
    }
    case "decided": {
      const d = h?.decisions?.[e.actorId];
      return d === "pass" ? `${actorName} passed on a home` : d === "shortlist" ? `${actorName} shortlisted a home` : `${actorName} is interested in a home`;
    }
    case "commented":
      return `${actorName} commented`;
    case "replied":
      return `${actorName} replied`;
    case "tour_requested":
      return `${actorName} requested a tour`;
    case "tour_suggested":
      return `${actorName} suggested a tour`;
    case "tour_scheduled":
      return `${actorName} scheduled a tour`;
    case "tour_rescheduled":
      return `${actorName} rescheduled a tour`;
    case "tour_cancelled":
      return `${actorName} cancelled a tour`;
    case "tour_completed":
      return `${actorName} marked a tour as done`;
    case "archived":
      return `${actorName} archived a home`;
    case "restored":
      return `${actorName} restored a home`;
  }
}

/** Newest first. Includes read items so the inbox doubles as an activity log. */
export function notificationsFor(ws: Workspace, pid: string, limit = 100): Notification[] {
  const unread = new Set(unreadEvents(ws, pid).map((e) => e.id));
  const muted = new Set(ws.notifyPrefs?.[pid]?.muted ?? []);
  return (ws.events ?? [])
    .filter((e) => e.actorId !== pid && !(e.propertyId && muted.has(e.propertyId)))
    .sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))
    .slice(0, limit)
    .map((e) => {
      const actorName = participant(ws, e.actorId)?.name ?? "Someone";
      return { ...e, unread: unread.has(e.id), actorName, message: describeEvent(e, actorName, ws) };
    });
}

// ---------------------------------------------------------------------------
// Views: tabs, filters, sorting, disagreement
// ---------------------------------------------------------------------------

export type WorkspaceTab = "all" | "feedback" | "shortlist" | "tour_requested" | "scheduled" | "passed";
export const WORKSPACE_TABS: { key: WorkspaceTab; label: string }[] = [
  { key: "all", label: "Active homes" },
  { key: "feedback", label: "Need feedback" },
  { key: "shortlist", label: "Shortlist" },
  { key: "tour_requested", label: "Tour requested" },
  { key: "scheduled", label: "Scheduled" },
  { key: "passed", label: "Passed / Archived" },
];

export function openTour(ws: Workspace, propertyId: string): Tour | undefined {
  return ws.tours
    .filter((t) => t.propertyId === propertyId && t.v2Status && t.v2Status !== "cancelled" && t.v2Status !== "completed")
    .sort((a, b) => b.at - a.at)[0];
}

/** Buyer-side participants disagree: someone passed while someone else wants it. */
export function householdDisagreement(ws: Workspace, h: SharedHome): boolean {
  const ids = buyerIds(ws);
  const ds = ids.map((id) => h.decisions?.[id]).filter(Boolean) as Decision[];
  const tourWanted = ws.tours.some((t) => t.propertyId === h.propertyId && t.v2Status === "requested");
  const positive = ds.some((d) => d !== "pass") || tourWanted;
  return ds.includes("pass") && positive;
}

function passedFor(ws: Workspace, h: SharedHome, pid: string): boolean {
  if (h.archivedAt) return true;
  if (!isAgent(pid)) return h.decisions?.[pid] === "pass";
  const ids = buyerIds(ws);
  const ds = ids.map((id) => h.decisions?.[id]);
  return ds.some((d) => d === "pass") && ds.every((d) => d === "pass" || d === undefined) && !householdDisagreement(ws, h);
}

export function inTab(ws: Workspace, h: SharedHome, pid: string, tab: WorkspaceTab): boolean {
  const passed = passedFor(ws, h, pid);
  if (tab === "passed") return passed;
  if (passed) return false;
  const tour = openTour(ws, h.propertyId);
  switch (tab) {
    case "all":
      return true;
    case "feedback": {
      if (isAgent(pid)) return buyerIds(ws).every((id) => h.ratings?.[id] === undefined && h.decisions?.[id] === undefined);
      return h.ratings?.[pid] === undefined && h.decisions?.[pid] === undefined;
    }
    case "shortlist":
      return buyerIds(ws).some((id) => h.decisions?.[id] === "shortlist") || (!isAgent(pid) && h.decisions?.[pid] === "shortlist");
    case "tour_requested":
      return tour?.v2Status === "requested" || tour?.v2Status === "suggested";
    case "scheduled":
      return tour?.v2Status === "scheduled";
  }
}

export function tabCounts(ws: Workspace, pid: string): Record<WorkspaceTab, number> {
  const out = { all: 0, feedback: 0, shortlist: 0, tour_requested: 0, scheduled: 0, passed: 0 } as Record<WorkspaceTab, number>;
  for (const h of ws.sharedHomes) for (const t of WORKSPACE_TABS) if (inTab(ws, h, pid, t.key)) out[t.key]++;
  return out;
}

export type AddedByFilter = "anyone" | "me" | "agent" | "household" | "suggested";

export function addedByMatches(h: SharedHome, pid: string, f: AddedByFilter): boolean {
  switch (f) {
    case "anyone":
      return true;
    case "me":
      return h.addedById === pid && h.source !== "system";
    case "agent":
      return h.source === "agent";
    case "household":
      return h.source === "buyer";
    case "suggested":
      return h.source === "system";
  }
}

export type WorkspaceSort = "activity" | "shared" | "listed";

/**
 * "activity" and "shared" use workspace timestamps; "listed" uses the listing's own
 * on-market date, supplied by the caller (unknown dates sort last). The two are never mixed.
 */
export function sortHomes(homes: SharedHome[], sort: WorkspaceSort, listedAt?: (propertyId: string) => number | undefined): SharedHome[] {
  const key = (h: SharedHome): number =>
    sort === "activity" ? h.lastActivityAt ?? h.at : sort === "shared" ? h.at : listedAt?.(h.propertyId) ?? Number.NEGATIVE_INFINITY;
  return [...homes].sort((a, b) => key(b) - key(a) || a.propertyId.localeCompare(b.propertyId));
}
