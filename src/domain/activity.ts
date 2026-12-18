/**
 * Hot Sheet 2.0 — listing chronology, change events, and per-user review state.
 * Pure and deterministic; storage and provider I/O live elsewhere.
 *
 * Timestamps (all UTC ms):
 *  - listedAt        when the listing went on market, WITH precision + provenance.
 *                    Date-only feeds stay date-only; never invented minute times.
 *  - modifiedAt      source modification time — NEVER used to rank as "new".
 *  - firstObservedAt when Vastu Ready first ingested the listing.
 *  - lastObservedAt  last successful sync that saw it.
 *
 * Events are derived only from OBSERVED transitions between snapshots. A missing
 * prior state never produces a status-change event. Event ids are deterministic,
 * so re-ingesting the same snapshot is a no-op (idempotent).
 */

export type TimePrecision = "datetime" | "date" | "unknown";

export type ListedAt = {
  value: number | null;
  precision: TimePrecision;
  /** Provider field it came from (e.g. "OnMarketTimestamp", "OnMarketDate"). */
  field: string | null;
};

export type ListingRecord = {
  key: string; // `${sourceMls}:${sourceId}`
  sourceMls: string;
  sourceId: string;
  /** Catalog property id (for evidence / matching), when linked. */
  propertyId: string | null;
  address: string;
  city: string;
  price: number | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  status: string | null;
  listedAt: ListedAt;
  modifiedAt: number | null;
  firstObservedAt: number;
  lastObservedAt: number;
  photoUrl: string | null;
  demo: boolean;
};

/** One provider observation of a listing (input to the diff). */
export type ListingObservation = Omit<ListingRecord, "firstObservedAt" | "lastObservedAt"> & {
  /** Source timestamps when the feed provides them. */
  priceChangedAt?: number | null;
  statusChangedAt?: number | null;
};

export type ActivityType = "new_listing" | "recently_discovered" | "price_change" | "status_change" | "back_on_market";

export type ActivityEvent = {
  id: string;
  listingKey: string;
  type: ActivityType;
  at: number;
  /** "source" = provider timestamp; "observed" = when we saw the change. */
  atSource: "source" | "observed";
  from?: string | number | null;
  to?: string | number | null;
  priceDelta?: number;
  pricePct?: number;
};

const ACTIVE = new Set(["active", "coming soon", "active under contract"]);
const OFF_MARKET = new Set(["withdrawn", "expired", "canceled", "cancelled", "closed", "hold", "temp off market", "pending", "off market"]);
const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

const DAY = 86_400_000;

/**
 * Decide whether a first-seen listing is genuinely NEW or merely newly DISCOVERED.
 * New = listed on/after the previous successful sync watermark (minus overlap), or —
 * on a first-ever sync — listed within `freshMs` of observation. Otherwise it is
 * "recently discovered": we never present ingestion time as the MLS listing time.
 */
export function classifyFirstSeen(
  listedAt: ListedAt,
  observedAt: number,
  watermark: number | null,
  opts: { overlapMs?: number; freshMs?: number } = {},
): "new_listing" | "recently_discovered" {
  if (listedAt.value == null || listedAt.precision === "unknown") return "recently_discovered";
  const overlap = opts.overlapMs ?? DAY;
  const fresh = opts.freshMs ?? 2 * DAY;
  // Date-only: compare whole days (end of the listed day).
  const listed = listedAt.precision === "date" ? listedAt.value + DAY - 1 : listedAt.value;
  if (watermark != null) return listed >= watermark - overlap ? "new_listing" : "recently_discovered";
  return observedAt - listed <= fresh ? "new_listing" : "recently_discovered";
}

/**
 * Apply one observation to the prior record. Returns the updated record plus any
 * NEW events. Original chronology (listedAt) is never reset by later edits.
 */
export function diffObservation(
  prev: ListingRecord | null,
  next: ListingObservation,
  observedAt: number,
  watermark: number | null,
): { record: ListingRecord; events: ActivityEvent[] } {
  const events: ActivityEvent[] = [];
  if (!prev) {
    const type = classifyFirstSeen(next.listedAt, observedAt, watermark);
    const at = type === "new_listing" && next.listedAt.value != null ? next.listedAt.value : observedAt;
    events.push({
      id: `${next.key}:${type}`,
      listingKey: next.key,
      type,
      at,
      atSource: type === "new_listing" ? "source" : "observed",
      to: next.price,
    });
    const { priceChangedAt: _p, statusChangedAt: _s, ...rest } = next;
    void _p;
    void _s;
    return { record: { ...rest, firstObservedAt: observedAt, lastObservedAt: observedAt }, events };
  }

  // Price change (only when both sides are known).
  if (prev.price != null && next.price != null && prev.price !== next.price) {
    const at = next.priceChangedAt ?? observedAt;
    const delta = next.price - prev.price;
    events.push({
      id: `${next.key}:price:${prev.price}->${next.price}:${next.priceChangedAt ?? "obs"}`,
      listingKey: next.key,
      type: "price_change",
      at,
      atSource: next.priceChangedAt ? "source" : "observed",
      from: prev.price,
      to: next.price,
      priceDelta: delta,
      pricePct: Math.round((delta / prev.price) * 1000) / 10,
    });
  }

  // Status transition (only observed transitions; unknown prior → no event).
  const ps = norm(prev.status);
  const ns = norm(next.status);
  if (ps && ns && ps !== ns) {
    const back = OFF_MARKET.has(ps) && ACTIVE.has(ns);
    const at = next.statusChangedAt ?? observedAt;
    events.push({
      id: `${next.key}:${back ? "bom" : "status"}:${ps}->${ns}:${next.statusChangedAt ?? "obs"}`,
      listingKey: next.key,
      type: back ? "back_on_market" : "status_change",
      at,
      atSource: next.statusChangedAt ? "source" : "observed",
      from: prev.status,
      to: next.status,
    });
  }

  // Keep the original chronology: a known listedAt is never replaced by a later edit.
  const listedAt = prev.listedAt.value != null ? prev.listedAt : next.listedAt;
  const { priceChangedAt: _p, statusChangedAt: _s, ...rest } = next;
  void _p;
  void _s;
  return {
    record: { ...rest, listedAt, firstObservedAt: prev.firstObservedAt, lastObservedAt: observedAt },
    events,
  };
}

export type ActivityStore = {
  records: Record<string, ListingRecord>;
  events: Record<string, ActivityEvent>;
  /** Start time of the last fully-persisted successful sync. */
  lastSuccessfulSyncAt: number | null;
};

export const emptyActivity = (): ActivityStore => ({ records: {}, events: {}, lastSuccessfulSyncAt: null });

/**
 * Ingest a batch idempotently. The watermark only advances after the whole batch
 * is applied (callers persist first, then commit `lastSuccessfulSyncAt`).
 */
export function ingest(store: ActivityStore, batch: ListingObservation[], observedAt: number): ActivityStore {
  const records = { ...store.records };
  const events = { ...store.events };
  for (const obs of batch) {
    const { record, events: evs } = diffObservation(records[obs.key] ?? null, obs, observedAt, store.lastSuccessfulSyncAt);
    records[obs.key] = record;
    for (const e of evs) if (!events[e.id]) events[e.id] = e; // dedupe replays
  }
  return { records, events, lastSuccessfulSyncAt: observedAt };
}

// ---- Chronology ordering + cursor pagination ------------------------------------

/** Start of the calendar day (in `tz`) containing `ms`, as UTC ms — for date-only ties. */
export function dayKey(ms: number, tz = "America/New_York"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
}

/**
 * Newest-listed first. Same calendar day: exact timestamps before date-only
 * entries (we don't know when in the day those were listed). Stable tie-break
 * on listing key. Unknown listing dates are NOT ordered here (separate group).
 */
export function compareChronology(a: ListingRecord, b: ListingRecord, tz = "America/New_York"): number {
  const av = a.listedAt.value ?? -Infinity;
  const bv = b.listedAt.value ?? -Infinity;
  const ad = a.listedAt.value != null ? dayKey(av, tz) : "";
  const bd = b.listedAt.value != null ? dayKey(bv, tz) : "";
  if (ad !== bd) return ad < bd ? 1 : -1;
  const ap = a.listedAt.precision === "datetime" ? 0 : 1;
  const bp = b.listedAt.precision === "datetime" ? 0 : 1;
  if (ap !== bp) return ap - bp;
  if (av !== bv) return bv - av;
  return a.key.localeCompare(b.key);
}

export function chronologicalListings(
  records: ListingRecord[],
  tz = "America/New_York",
): { dated: ListingRecord[]; undated: ListingRecord[] } {
  const dated = records.filter((r) => r.listedAt.value != null && r.listedAt.precision !== "unknown");
  const undated = records
    .filter((r) => r.listedAt.value == null || r.listedAt.precision === "unknown")
    .sort((a, b) => b.firstObservedAt - a.firstObservedAt || a.key.localeCompare(b.key));
  return { dated: dated.sort((a, b) => compareChronology(a, b, tz)), undated };
}

export const compareEvents = (a: ActivityEvent, b: ActivityEvent) => b.at - a.at || a.id.localeCompare(b.id);

/**
 * Stable cursor pagination: the cursor is the LAST ITEM's identity, and the next
 * page starts strictly after it by the same comparator — so rows inserted above
 * (later arrivals) never shift, duplicate or skip tied rows.
 */
export function pageAfter<T>(sorted: T[], cursor: T | null, limit: number, cmp: (a: T, b: T) => number): { items: T[]; next: T | null } {
  const start = cursor == null ? 0 : sorted.findIndex((x) => cmp(x, cursor) > 0);
  if (start === -1) return { items: [], next: null };
  const items = sorted.slice(start, start + limit);
  const more = start + limit < sorted.length;
  return { items, next: more ? items[items.length - 1] : null };
}

// ---- Time windows ------------------------------------------------------------------

export type TimeWindow =
  | { kind: "since_visit"; since: number | null }
  | { kind: "since_sync"; since: number | null }
  | { kind: "hours"; hours: number }
  | { kind: "range"; from: number; to: number }
  | { kind: "all" };

/** Events in window (event time). */
export function eventInWindow(e: ActivityEvent, w: TimeWindow, now: number): boolean {
  switch (w.kind) {
    case "all":
      return true;
    case "since_visit":
    case "since_sync":
      return w.since == null ? true : e.at > w.since;
    case "hours":
      return e.at >= now - w.hours * 3_600_000 && e.at <= now;
    case "range":
      return e.at >= w.from && e.at <= w.to;
  }
}

/**
 * New-listings window. "Since last visit/sync" = what YOU haven't seen (first
 * observed after the baseline). Hour windows / ranges use the source listed time;
 * a date-only listing is included when its day overlaps the window.
 */
export function listingInWindow(r: ListingRecord, w: TimeWindow, now: number): boolean {
  if (w.kind === "all") return true;
  if (w.kind === "since_visit" || w.kind === "since_sync") return w.since == null ? true : r.firstObservedAt > w.since;
  if (r.listedAt.value == null) return false;
  const start = r.listedAt.value;
  const end = r.listedAt.precision === "date" ? start + DAY - 1 : start;
  const from = w.kind === "hours" ? now - w.hours * 3_600_000 : w.from;
  const to = w.kind === "hours" ? now : w.to;
  return end >= from && start <= to;
}

// ---- Per-user review state ---------------------------------------------------------

/**
 * Agent-specific review state (stored in the user's own owner-scoped state, so it
 * never leaks to another agent or a client). Seen ≠ reviewed: opening a listing
 * marks it seen; only an explicit action marks its EVENTS reviewed. New activity on
 * a reviewed listing is a new, unreviewed event.
 */
export type ReviewState = {
  version: 1;
  seen: Record<string, number>;
  reviewedEvents: Record<string, number>;
  dismissed: Record<string, number>;
  /** Last time the user opened the Hot Sheet. */
  lastVisitAt: number | null;
  /** Stable baseline for "new since last visit" during this session. */
  sessionBaseline: number | null;
  sessionStartedAt: number | null;
  lastUndo: { eventIds: string[]; at: number } | null;
};

export const emptyReview = (): ReviewState => ({
  version: 1,
  seen: {},
  reviewedEvents: {},
  dismissed: {},
  lastVisitAt: null,
  sessionBaseline: null,
  sessionStartedAt: null,
  lastUndo: null,
});

const SESSION_GAP = 30 * 60_000;

/** Begin (or continue) a visit session. The baseline stays fixed within a session. */
export function startVisit(s: ReviewState, now: number): ReviewState {
  const continuing = s.sessionStartedAt != null && s.lastVisitAt != null && now - s.lastVisitAt < SESSION_GAP;
  if (continuing) return { ...s, lastVisitAt: now };
  return { ...s, sessionBaseline: s.lastVisitAt, sessionStartedAt: now, lastVisitAt: now };
}

export const markSeen = (s: ReviewState, listingKey: string, now: number): ReviewState => ({
  ...s,
  seen: { ...s.seen, [listingKey]: now },
});

const MAX_REVIEWED = 5000;
export function markReviewed(s: ReviewState, eventIds: string[], now: number): ReviewState {
  const fresh = eventIds.filter((id) => !s.reviewedEvents[id]);
  let reviewed = { ...s.reviewedEvents };
  for (const id of fresh) reviewed[id] = now;
  const keys = Object.keys(reviewed);
  if (keys.length > MAX_REVIEWED) {
    reviewed = Object.fromEntries(Object.entries(reviewed).sort((a, b) => b[1] - a[1]).slice(0, MAX_REVIEWED));
  }
  return { ...s, reviewedEvents: reviewed, lastUndo: fresh.length ? { eventIds: fresh, at: now } : s.lastUndo };
}

export function undoReview(s: ReviewState): ReviewState {
  if (!s.lastUndo) return s;
  const reviewed = { ...s.reviewedEvents };
  for (const id of s.lastUndo.eventIds) delete reviewed[id];
  return { ...s, reviewedEvents: reviewed, lastUndo: null };
}

export const dismiss = (s: ReviewState, key: string, now: number): ReviewState => ({ ...s, dismissed: { ...s.dismissed, [key]: now } });
export const undismiss = (s: ReviewState, key: string): ReviewState => {
  const d = { ...s.dismissed };
  delete d[key];
  return { ...s, dismissed: d };
};

export const isEventReviewed = (s: ReviewState, e: ActivityEvent) => !!s.reviewedEvents[e.id];

export function unreviewedEvents(s: ReviewState, events: ActivityEvent[]): ActivityEvent[] {
  return events.filter((e) => !s.reviewedEvents[e.id]);
}

export function isListingUnreviewed(s: ReviewState, key: string, events: ActivityEvent[]): boolean {
  return events.some((e) => e.listingKey === key && !s.reviewedEvents[e.id]);
}

/** Sanitize persisted review state (untrusted JSON from storage). */
export function sanitizeReview(raw: unknown): ReviewState {
  const base = emptyReview();
  if (!raw || typeof raw !== "object") return base;
  const o = raw as Record<string, unknown>;
  const rec = (v: unknown) =>
    v && typeof v === "object"
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, n]) => typeof n === "number").slice(0, MAX_REVIEWED)) as Record<string, number>
      : {};
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    version: 1,
    seen: rec(o.seen),
    reviewedEvents: rec(o.reviewedEvents),
    dismissed: rec(o.dismissed),
    lastVisitAt: num(o.lastVisitAt),
    sessionBaseline: num(o.sessionBaseline),
    sessionStartedAt: num(o.sessionStartedAt),
    lastUndo: null,
  };
}

export const ACTIVITY_LABEL: Record<ActivityType, string> = {
  new_listing: "New listing",
  recently_discovered: "Recently discovered",
  price_change: "Price change",
  status_change: "Status change",
  back_on_market: "Back on market",
};
