"use client";

import { activityQuery } from "@/lib/demo-anchor";
import * as React from "react";
import Link from "next/link";
import { RefreshCw, Loader2, CheckCheck, Undo2, EyeOff, Bookmark, BookmarkCheck, Users, ChevronDown, AlertTriangle, ArrowDownRight, ArrowUpRight, Images } from "lucide-react";
import { PropertyImage } from "@/components/vastu/property-image";
import { Card, CardBody, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { formatUsd } from "@/lib/format";
import {
  ACTIVITY_LABEL,
  chronologicalListings,
  compareChronology,
  compareEvents,
  eventInWindow,
  listingInWindow,
  markReviewed,
  markSeen,
  pageAfter,
  startVisit,
  undoReview,
  dismiss,
  type ActivityEvent,
  type ListingRecord,
  type TimeWindow,
} from "@/domain/activity";
import type { Property } from "@/domain/property";
import { propertyEvidence, withListingFacts, type Evidence } from "@/domain/evidence";
import { criteriaOf, type SearchCriteria } from "@/domain/criteria";
import { evaluateMatch } from "@/domain/match";
import { parseSearchText } from "@/domain/nl-search";
import { useEvidenceFn } from "@/lib/use-evidence";
import { reverseMatch, type ClientProfile, type ReverseMatch } from "@/domain/reverse-match";

type Payload = {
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

type Tab = "new" | "all" | "price" | "back" | "status" | "unreviewed" | "matches";
type WindowKey = "visit" | "sync" | "24" | "48" | "168" | "720" | "all" | "custom";

const TZ = "America/New_York";
const PAGE = 12;
const STALE_MS = 26 * 3_600_000; // daily schedule + slack

const fmtDateTime = (ms: number) =>
  new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(ms);
const fmtDate = (ms: number) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" }).format(ms);

function listedLabel(r: ListingRecord): string {
  if (r.listedAt.value == null) return `Listing date not provided · first seen ${fmtDate(r.firstObservedAt)}`;
  return r.listedAt.precision === "date" ? `Listed ${fmtDate(r.listedAt.value)} (date only)` : `Listed ${fmtDateTime(r.listedAt.value)}`;
}

function facingText(e: Evidence<string>): { text: string; tone: "good" | "caution" | "neutral" } {
  if (e.value == null) return { text: "Facing unknown", tone: "neutral" };
  const st = e.source === "demo" ? "demo data" : e.state === "confirmed" ? "confirmed" : e.state === "reported" ? "listing-reported" : e.state === "conflicting" ? "sources disagree" : "estimated";
  return { text: `Faces ${e.value} · ${st}`, tone: e.state === "confirmed" ? "good" : "caution" };
}

export function HotSheetV2() {
  const { hotSheetReview: review, updateReview, savedSearches, workspaces, toggleSaved, isSaved, role } = useUserState();
  const evidenceFn = useEvidenceFn();
  const [mode, setMode] = React.useState<"demo" | "live">("demo");
  const [data, setData] = React.useState<Payload | null>(null);
  const [pending, setPending] = React.useState<Payload | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<Tab>("new");
  const [win, setWin] = React.useState<WindowKey>("48");
  const [custom, setCustom] = React.useState<{ from: string; to: string }>({ from: "", to: "" });
  const [pages, setPages] = React.useState(1);
  const [confirmAll, setConfirmAll] = React.useState(false);
  const [expanded, setExpanded] = React.useState<string | null>(null);
  const visitStarted = React.useRef(false);
  const dataRef = React.useRef<Payload | null>(null);
  React.useEffect(() => {
    dataRef.current = data;
  }, [data]);

  // Stable "new since last visit" baseline for this session.
  React.useEffect(() => {
    if (visitStarted.current) return;
    visitStarted.current = true;
    updateReview((r) => startVisit(r, Date.now()));
  }, [updateReview]);

  const load = React.useCallback(
    async (opts: { replace: boolean }) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/hot-sheet/activity?${activityQuery(mode)}`, { cache: "no-store" });
        if (res.status === 401 || res.status === 402) {
          setError(res.status === 401 ? "Sign in to view the Hot Sheet." : "The Hot Sheet needs an active plan.");
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const j = (await res.json()) as Payload;
        const cur = dataRef.current;
        if (!opts.replace && cur && cur.mode === j.mode) {
          const known = new Set(cur.events.map((e) => e.id));
          if (j.events.some((e) => !known.has(e.id))) {
            setPending(j); // offer new activity; don't shift the list under the user
            return;
          }
        }
        setPending(null);
        setData(j);
      } catch (e) {
        setError(`Couldn't load activity (${(e as Error).message}). Showing the last loaded data.`);
      } finally {
        setLoading(false);
      }
    },
    [mode],
  );

  React.useEffect(() => {
    void (async () => {
      await Promise.resolve();
      await load({ replace: true });
    })();
  }, [load]);

  const now = data?.now ?? 0;
  const tw: TimeWindow = React.useMemo(() => {
    switch (win) {
      case "visit":
        return { kind: "since_visit", since: review.sessionBaseline };
      case "sync":
        return { kind: "since_sync", since: data?.lastSuccessfulSyncAt ? data.lastSuccessfulSyncAt - 6 * 3_600_000 : null };
      case "all":
        return { kind: "all" };
      case "custom": {
        const from = custom.from ? Date.parse(`${custom.from}T00:00:00`) : 0;
        const to = custom.to ? Date.parse(`${custom.to}T23:59:59`) : now;
        return { kind: "range", from, to };
      }
      default:
        return { kind: "hours", hours: Number(win) };
    }
  }, [win, review.sessionBaseline, data?.lastSuccessfulSyncAt, custom, now]);

  const props = React.useMemo(() => new Map((data?.properties ?? []).map((p) => [p.id, p])), [data]);
  const records = React.useMemo(() => new Map((data?.records ?? []).map((r) => [r.key, r])), [data]);
  const events = React.useMemo(() => [...(data?.events ?? [])].sort(compareEvents), [data]);
  const eventsByListing = React.useMemo(() => {
    const m = new Map<string, ActivityEvent[]>();
    for (const e of events) m.set(e.listingKey, [...(m.get(e.listingKey) ?? []), e]);
    return m;
  }, [events]);

  // Client profiles the agent owns (saved searches linked to client workspaces).
  const profiles: ClientProfile[] = React.useMemo(
    () =>
      savedSearches
        .filter((s) => s.workspaceId)
        .map((s) => {
          const ws = workspaces.find((w) => w.id === s.workspaceId);
          return {
            profileId: s.id,
            clientId: s.workspaceId,
            clientName: ws?.clientName ?? s.name,
            criteria: criteriaOf(s),
            sharedPropertyIds: new Set((ws?.sharedHomes ?? []).map((h) => h.propertyId)),
          };
        }),
    [savedSearches, workspaces],
  );
  const matchesByListing = React.useMemo(() => {
    const m = new Map<string, ReverseMatch>();
    if (!profiles.length) return m;
    for (const r of records.values()) {
      const p = r.propertyId ? props.get(r.propertyId) : null;
      if (!p) continue;
      m.set(r.key, reverseMatch(p.id, withListingFacts(evidenceFn(p), r), profiles, { now, listedAt: r.listedAt.value }));
    }
    return m;
  }, [records, props, profiles, now, evidenceFn]);

  // Plain-language filter (deterministic parser, same criteria engine as client matching).
  const [filterText, setFilterText] = React.useState("");
  const [filterApplied, setFilterApplied] = React.useState<{ text: string; criteria: SearchCriteria; recognized: string[]; unsupported: string[] } | null>(null);
  const [filterConfirmedOnly, setFilterConfirmedOnly] = React.useState(false);
  const filterBucket = React.useMemo(() => {
    if (!filterApplied) return null;
    const m = new Map<string, "confirmed" | "potential" | "fail">();
    for (const r of records.values()) {
      const p = r.propertyId ? props.get(r.propertyId) : undefined;
      if (!p) {
        m.set(r.key, "potential");
        continue;
      }
      m.set(r.key, evaluateMatch(filterApplied.criteria, withListingFacts(evidenceFn(p), r), { now, listedAt: r.listedAt.value }).bucket);
    }
    return m;
  }, [filterApplied, records, props, evidenceFn, now]);
  const visible = (k: string) => {
    if (review.dismissed[k]) return false;
    if (!filterBucket) return true;
    const b = filterBucket.get(k);
    return filterConfirmedOnly ? b === "confirmed" : b !== "fail";
  };
  const unreviewed = events.filter((e) => !review.reviewedEvents[e.id] && visible(e.listingKey));

  // ---- Tab contents ----
  const listingRows: { dated: ListingRecord[]; undated: ListingRecord[] } = React.useMemo(() => {
    const all = [...records.values()].filter((r) => visible(r.key));
    let pick = all;
    if (tab === "new") {
      const newKeys = new Set(events.filter((e) => e.type === "new_listing" || e.type === "recently_discovered").map((e) => e.listingKey));
      pick = all.filter((r) => newKeys.has(r.key) && listingInWindow(r, tw, now));
    } else if (tab === "matches") {
      pick = all.filter((r) => {
        const m = matchesByListing.get(r.key);
        return m && (m.confirmed.length || m.potential.length);
      });
    }
    return chronologicalListings(pick, TZ);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records, events, tab, tw, now, matchesByListing, review.dismissed, filterBucket, filterConfirmedOnly]);

  const eventRows: ActivityEvent[] = React.useMemo(() => {
    const type: Partial<Record<Tab, ActivityEvent["type"]>> = { price: "price_change", back: "back_on_market", status: "status_change" };
    let list = events.filter((e) => visible(e.listingKey) && eventInWindow(e, tw, now));
    if (type[tab]) list = list.filter((e) => e.type === type[tab]);
    if (tab === "unreviewed") list = list.filter((e) => !review.reviewedEvents[e.id]);
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, tab, tw, now, review.reviewedEvents, review.dismissed, filterBucket, filterConfirmedOnly]);

  const listingMode = tab === "new" || tab === "matches";
  const pagedListings = React.useMemo(() => {
    let cursor: ListingRecord | null = null;
    const out: ListingRecord[] = [];
    for (let i = 0; i < pages; i++) {
      const pg: { items: ListingRecord[]; next: ListingRecord | null } = pageAfter(listingRows.dated, cursor, PAGE, (a, b) => compareChronology(a, b, TZ));
      out.push(...pg.items);
      cursor = pg.next;
      if (!cursor) break;
    }
    return { items: out, more: out.length < listingRows.dated.length };
  }, [listingRows, pages]);
  const pagedEvents = React.useMemo(() => {
    let cursor: ActivityEvent | null = null;
    const out: ActivityEvent[] = [];
    for (let i = 0; i < pages; i++) {
      const pg: { items: ActivityEvent[]; next: ActivityEvent | null } = pageAfter(eventRows, cursor, PAGE, compareEvents);
      out.push(...pg.items);
      cursor = pg.next;
      if (!cursor) break;
    }
    return { items: out, more: out.length < eventRows.length };
  }, [eventRows, pages]);

  // Event ids in scope for bulk review.
  const scopeIds = (scope: "page" | "all") => {
    if (listingMode) {
      const keys = new Set((scope === "page" ? pagedListings.items : [...listingRows.dated, ...listingRows.undated]).map((r) => r.key));
      return events.filter((e) => keys.has(e.listingKey) && !review.reviewedEvents[e.id]).map((e) => e.id);
    }
    return (scope === "page" ? pagedEvents.items : eventRows).filter((e) => !review.reviewedEvents[e.id]).map((e) => e.id);
  };

  /** What a bulk action covers, counted in the unit the rows show (listings on listing tabs, activities otherwise). */
  const scopeLabel = (scope: "page" | "all") => {
    const ids = scopeIds(scope);
    if (!listingMode) return { ids, n: ids.length, noun: ids.length === 1 ? "activity" : "activities" };
    const idSet = new Set(ids);
    const keys = new Set(events.filter((e) => idSet.has(e.id)).map((e) => e.listingKey));
    return { ids, n: keys.size, noun: keys.size === 1 ? "listing" : "listings" };
  };

  const stale = data?.lastSuccessfulSyncAt != null && now - data.lastSuccessfulSyncAt > STALE_MS;
  const tabCount = (t: Tab) => {
    const type: Partial<Record<Tab, ActivityEvent["type"]>> = { price: "price_change", back: "back_on_market", status: "status_change" };
    if (t === "unreviewed") return unreviewed.length;
    if (type[t]) return unreviewed.filter((e) => e.type === type[t]).length;
    if (t === "new") return unreviewed.filter((e) => e.type === "new_listing" || e.type === "recently_discovered").length;
    return 0;
  };

  const TABS: { key: Tab; label: string }[] = [
    { key: "new", label: "New listings" },
    { key: "all", label: "All activity" },
    { key: "price", label: "Price changes" },
    { key: "back", label: "Back on market" },
    { key: "status", label: "Status changes" },
    { key: "unreviewed", label: "Unreviewed" },
    ...(role === "realtor" || profiles.length ? [{ key: "matches" as Tab, label: "Client matches" }] : []),
  ];
  const WINDOWS: { key: WindowKey; label: string }[] = [
    { key: "visit", label: "Since last visit" },
    { key: "sync", label: "Since last sync" },
    { key: "24", label: "24h" },
    { key: "48", label: "48h" },
    { key: "168", label: "7 days" },
    { key: "720", label: "30 days" },
    { key: "all", label: "All" },
    { key: "custom", label: "Custom" },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.75rem] font-semibold tracking-tight text-ink md:text-[2rem]">Hot Sheet</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-2">
            {data?.demo ? <Badge tone="caution">Demo — fictional listings</Badge> : data?.connected ? <Badge tone="good">Live MLS</Badge> : <Badge tone="neutral">Not connected</Badge>}
            <span>
              {data?.lastSuccessfulSyncAt ? `Last successful sync ${fmtDateTime(data.lastSuccessfulSyncAt)} ET` : data ? "No successful sync yet" : "Loading…"}
            </span>
            {stale ? <Badge tone="caution"><AlertTriangle size={11} className="mr-1 inline" />Data may be stale</Badge> : null}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-sm border border-line bg-surface-2 p-0.5" role="radiogroup" aria-label="Data source">
            {(["demo", "live"] as const).map((m) => (
              <button key={m} role="radio" aria-checked={mode === m} onClick={() => { setMode(m); setPages(1); }} className={`min-h-9 rounded-[6px] px-3 text-xs font-medium ${mode === m ? "bg-surface text-ink shadow-xs" : "text-ink-2"}`}>
                {m === "demo" ? "Demo" : "Live feed"}
              </button>
            ))}
          </div>
          <Button variant="secondary" size="sm" onClick={() => void load({ replace: false })} disabled={loading}>
            {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Refresh
          </Button>
        </div>
      </div>

      {error ? <p className="mt-3 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-concern">{error}</p> : null}
      {data && !data.connected && !data.demo ? (
        <Card className="mt-4"><CardBody className="text-sm text-ink-2">{data.message} Switch to Demo to explore the workflow.</CardBody></Card>
      ) : null}
      {data?.lastError ? <p className="mt-2 text-xs text-concern">Last sync error: {data.lastError}</p> : null}

      {pending ? (
        <button onClick={() => { setData(pending); setPending(null); }} className="mt-4 w-full rounded-lg border border-forest bg-sage-soft px-4 py-2 text-sm font-medium text-forest">
          New activity is available — show it
        </button>
      ) : null}

      {/* Tabs */}
      <div role="tablist" aria-label="Hot Sheet views" className="mt-5 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => { setTab(t.key); setPages(1); }} className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${tab === t.key ? "border-forest text-forest" : "border-transparent text-ink-2 hover:text-ink"}`}>
            {t.label}
            {tabCount(t.key) ? <span className="ml-1.5 rounded-pill bg-forest px-1.5 py-0.5 text-[0.65rem] text-on-action">{tabCount(t.key)}</span> : null}
          </button>
        ))}
      </div>

      {/* Time window */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Time window">
        {WINDOWS.map((w) => (
          <button key={w.key} role="radio" aria-checked={win === w.key} onClick={() => { setWin(w.key); setPages(1); }} className={`rounded-pill border px-2.5 py-1 text-xs ${win === w.key ? "border-forest bg-sage-soft text-forest" : "border-line text-ink-2 hover:bg-surface-2"}`}>
            {w.label}
          </button>
        ))}
        {win === "custom" ? (
          <span className="flex items-center gap-1 text-xs">
            <input type="date" aria-label="From date" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className="rounded border border-line bg-surface px-1.5 py-0.5" />
            to
            <input type="date" aria-label="To date" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className="rounded border border-line bg-surface px-1.5 py-0.5" />
          </span>
        ) : null}
        <span className="ml-auto text-xs text-muted">
          {win === "visit"
            ? review.sessionBaseline ? `Since ${fmtDateTime(review.sessionBaseline)} ET` : "First visit — showing everything"
            : listingMode && tab === "new" && win !== "sync" && win !== "all" ? "By listed date" : "Times in ET"}
        </span>
      </div>

      {/* Plain-language filter */}
      <form
        className="mt-3 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const t = filterText.trim();
          if (!t) return setFilterApplied(null);
          const r = parseSearchText(t, "hs");
          setFilterApplied({ text: t, criteria: r.criteria, recognized: r.recognized, unsupported: r.unsupported });
        }}
      >
        <input
          type="search"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filter: e.g. Cary under 900k, 4 beds, 2-car garage"
          aria-label="Filter listings in plain language"
          className="h-10 min-w-[14rem] flex-1 rounded-sm border border-line-strong bg-surface px-3 text-sm"
        />
        <Button size="sm" variant="secondary" type="submit">Apply filter</Button>
        {filterApplied ? (
          <>
            <label className="flex items-center gap-1.5 text-xs text-ink-2">
              <input type="checkbox" checked={filterConfirmedOnly} onChange={(e) => setFilterConfirmedOnly(e.target.checked)} /> Confirmed only
            </label>
            <Button size="sm" variant="ghost" type="button" onClick={() => { setFilterApplied(null); setFilterText(""); }}>Clear filter</Button>
          </>
        ) : null}
      </form>
      {filterApplied ? (
        <p className="mt-1 text-xs text-ink-2" data-hs-filter>
          Filtering by: {filterApplied.recognized.length ? filterApplied.recognized.join(" · ") : "nothing recognized"}
          {filterApplied.unsupported.length ? ` · not understood: ${filterApplied.unsupported.join(", ")}` : ""}
          {filterConfirmedOnly ? " · confirmed matches only" : " · confirmed and needs-checking (unknown facts aren't treated as a fail)"}
        </p>
      ) : null}

      {/* Bulk actions */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {(() => {
          const pageScope = scopeLabel("page");
          const allScope = scopeLabel("all");
          return (
            <>
              <Button size="sm" variant="secondary" data-bulk-page={pageScope.n} onClick={() => updateReview((r) => markReviewed(r, pageScope.ids, Date.now()))} disabled={!pageScope.n}>
                <CheckCheck size={13} /> Mark {pageScope.n} shown {pageScope.noun} reviewed
              </Button>
              {confirmAll ? (
                <span className="flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-2 py-1 text-xs">
                  Mark all {allScope.n} {allScope.noun} in this view reviewed{listingMode ? ` (${allScope.ids.length} activities)` : ""}?
                  <Button size="sm" onClick={() => { updateReview((r) => markReviewed(r, allScope.ids, Date.now())); setConfirmAll(false); }}>Yes, all</Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmAll(false)}>Cancel</Button>
                </span>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setConfirmAll(true)} disabled={!allScope.n}>All results…</Button>
              )}
            </>
          );
        })()}
        {review.lastUndo ? (
          <Button size="sm" variant="ghost" onClick={() => updateReview(undoReview)}><Undo2 size={13} /> Undo last review ({review.lastUndo.eventIds.length} {review.lastUndo.eventIds.length === 1 ? "activity" : "activities"})</Button>
        ) : null}
      </div>

      {/* Rows */}
      <div className="mt-4">
        {!data ? (
          <p className="text-sm text-muted">Loading activity…</p>
        ) : listingMode ? (
          <>
            <div className="overflow-clip rounded-lg border border-line bg-surface">
            <TableHead />
            {pagedListings.items.map((r, i, arr) => (
              <React.Fragment key={r.key}>
              {r.listedAt.value != null && (i === 0 || arr[i - 1].listedAt.value == null || dayGroup(arr[i - 1].listedAt.value!, now) !== dayGroup(r.listedAt.value, now)) ? (
                <h3 className="border-y border-line-2 bg-surface-2 px-4 py-1.5 text-xs font-semibold text-ink-2 first:border-t-0">{dayGroup(r.listedAt.value, now)}</h3>
              ) : null}
              <div className="border-b border-line-2 last:border-b-0">
              <ListingRow
                key={r.key}
                r={r}
                p={r.propertyId ? props.get(r.propertyId) ?? null : null}
                evs={eventsByListing.get(r.key) ?? []}
                reviewed={review.reviewedEvents}
                matches={matchesByListing.get(r.key) ?? null}
                expanded={expanded === r.key}
                onExpand={() => setExpanded((x) => (x === r.key ? null : r.key))}
                onSeen={() => updateReview((s) => markSeen(s, r.key, Date.now()))}
                onReview={() => updateReview((s) => markReviewed(s, (eventsByListing.get(r.key) ?? []).map((e) => e.id), Date.now()))}
                onDismiss={() => updateReview((s) => dismiss(s, r.key, Date.now()))}
                saved={r.propertyId ? isSaved(r.propertyId) : false}
                onSave={() => r.propertyId && toggleSaved(r.propertyId)}
              />
              </div>
              </React.Fragment>
            ))}
            </div>
            {tab === "new" && listingRows.undated.length ? (
              <div className="mt-6 overflow-clip rounded-lg border border-line bg-surface">
                <div className="border-b border-line-2 bg-surface-2 px-4 py-2">
                  <p className="text-xs font-semibold text-ink-2">Listing date unknown</p>
                  <p className="text-xs text-muted">The feed didn&apos;t include an on-market date, so these aren&apos;t ranked as new listings.</p>
                </div>
                {listingRows.undated.map((r) => (
                  <ListingRow key={r.key} r={r} p={r.propertyId ? props.get(r.propertyId) ?? null : null} evs={eventsByListing.get(r.key) ?? []} reviewed={review.reviewedEvents} matches={matchesByListing.get(r.key) ?? null} expanded={expanded === r.key} onExpand={() => setExpanded((x) => (x === r.key ? null : r.key))} onSeen={() => updateReview((s) => markSeen(s, r.key, Date.now()))} onReview={() => updateReview((s) => markReviewed(s, (eventsByListing.get(r.key) ?? []).map((e) => e.id), Date.now()))} onDismiss={() => updateReview((s) => dismiss(s, r.key, Date.now()))} saved={r.propertyId ? isSaved(r.propertyId) : false} onSave={() => r.propertyId && toggleSaved(r.propertyId)} />
                ))}
              </div>
            ) : null}
            {!pagedListings.items.length && !(tab === "new" && listingRows.undated.length) ? (
              <EmptyState tab={tab} hasProfiles={profiles.length > 0} />
            ) : null}
            {pagedListings.more ? <Button variant="secondary" onClick={() => setPages((p) => p + 1)}>Load more</Button> : null}
          </>
        ) : (
          <>
            <div className="divide-y divide-line-2 overflow-clip rounded-lg border border-line bg-surface">
            {pagedEvents.items.map((e) => {
              const r = records.get(e.listingKey);
              if (!r) return null;
              return (
                <EventRow key={e.id} e={e} r={r} reviewed={!!review.reviewedEvents[e.id]} onReview={() => updateReview((s) => markReviewed(s, [e.id], Date.now()))} />
              );
            })}
            </div>
            {!pagedEvents.items.length ? <EmptyState tab={tab} hasProfiles={profiles.length > 0} /> : null}
            {pagedEvents.more ? <Button variant="secondary" onClick={() => setPages((p) => p + 1)}>Load more</Button> : null}
          </>
        )}
      </div>
    </div>
  );
}

function EmptyState({ tab, hasProfiles }: { tab: Tab; hasProfiles: boolean }) {
  return (
    <Card className="mt-3">
      <CardBody className="text-sm text-ink-2">
        {tab === "matches" && !hasProfiles
          ? "No client profiles yet. Link a saved search to a client workspace to see which listings fit which clients."
          : "Nothing in this view for the selected time window. Try a wider window."}
      </CardBody>
    </Card>
  );
}

function ChangeBadge({ e }: { e: ActivityEvent }) {
  if (e.type === "price_change" && e.priceDelta != null) {
    const down = e.priceDelta < 0;
    return (
      <Badge tone={down ? "good" : "caution"}>
        {down ? <ArrowDownRight size={11} className="mr-0.5 inline" /> : <ArrowUpRight size={11} className="mr-0.5 inline" />}
        {formatUsd(Math.abs(e.priceDelta), { compact: true })} ({e.pricePct}%)
      </Badge>
    );
  }
  return <Badge tone={e.type === "back_on_market" ? "info" : e.type === "new_listing" ? "forest" : "neutral"}>{ACTIVITY_LABEL[e.type]}</Badge>;
}

const etDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

/** Today / Yesterday / weekday-date group label (ET) for an on-market time. */
export function dayGroup(ms: number, now: number): string {
  const d = etDay.format(ms);
  if (d === etDay.format(now)) return "Today";
  if (d === etDay.format(now - 86_400_000)) return "Yesterday";
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" }).format(ms);
}

function TableHead() {
  return (
    <div className="sticky top-16 z-10 hidden grid-cols-[minmax(0,3fr)_minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto] gap-3 border-b border-line bg-surface-2 px-4 py-2 text-xs font-medium text-ink-2 lg:grid">
      <span>Listing</span>
      <span>Listed / change</span>
      <span className="text-right">Price</span>
      <span>Facing</span>
      <span>Client fit</span>
      <span className="w-[8.5rem] text-right">Actions</span>
    </div>
  );
}

export function ListingRow({
  r, p, evs, reviewed, matches, expanded, onExpand, onSeen, onReview, onDismiss, saved, onSave,
}: {
  r: ListingRecord;
  p: Property | null;
  evs: ActivityEvent[];
  reviewed: Record<string, number>;
  matches: ReverseMatch | null;
  expanded: boolean;
  onExpand: () => void;
  onSeen: () => void;
  onReview: () => void;
  onDismiss: () => void;
  saved: boolean;
  onSave: () => void;
}) {
  const unrev = evs.filter((e) => !reviewed[e.id]);
  // Photos come only from the listing source (licensed MLS media). Sources without
  // photos (RentCast, fictional demo homes) show the drawn placeholder instead.
  const photos = (p?.images ?? []).filter((u) => /^https:\/\//i.test(u));
  const [showPhotos, setShowPhotos] = React.useState(false);
  const facing = p ? facingText(propertyEvidence(p).facing as Evidence<string>) : null;
  const mc = matches ? matches.confirmed.length + matches.potential.length : 0;
  const iconBtn = "grid h-11 w-11 place-items-center rounded-sm text-ink-2 hover:bg-surface-2 hover:text-ink lg:h-9 lg:w-9";
  return (
    <div className={unrev.length ? "bg-selected/25" : undefined}>
      <div className="grid gap-x-3 gap-y-1.5 px-4 py-3 lg:min-h-[64px] lg:grid-cols-[minmax(0,3fr)_minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto] lg:items-center">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-pill ${unrev.length ? "bg-action" : "bg-transparent"}`} aria-hidden />
          <div className="relative h-[66px] w-[88px] shrink-0 overflow-hidden rounded-md border border-line-2 bg-surface-2 lg:h-[54px] lg:w-[72px]">
            {p ? (
              <Link href={`/property/${encodeURIComponent(p.id)}`} onClick={onSeen} tabIndex={-1} aria-hidden className="block h-full w-full">
                <PropertyImage imageKey={r.key} url={photos[0] ?? null} alt="" rounded="rounded-md" />
              </Link>
            ) : (
              <PropertyImage imageKey={r.key} url={null} alt="" rounded="rounded-md" />
            )}
            {photos.length > 1 ? (
              <span className="pointer-events-none absolute bottom-1 right-1 rounded-sm bg-black/60 px-1 text-[11px] font-medium leading-4 text-white">{photos.length}</span>
            ) : null}
          </div>
          <div className="min-w-0">
            {p ? (
              <Link href={`/property/${encodeURIComponent(p.id)}`} onClick={onSeen} className="block truncate font-semibold text-ink hover:text-action">{r.address}</Link>
            ) : (
              <p className="truncate font-semibold text-ink">{r.address}</p>
            )}
            <p className="truncate text-xs text-ink-2">
              {r.city} · {r.beds ?? "?"} bd · {r.baths ?? "?"} ba{r.sqft ? ` · ${r.sqft.toLocaleString()} sqft` : ""}
              {r.demo ? " · fictional" : ""}
            </p>
            {photos.length > 1 ? (
              <button onClick={() => setShowPhotos((v) => !v)} aria-expanded={showPhotos} className="mt-0.5 inline-flex min-h-7 items-center gap-1 text-xs font-medium text-action hover:underline">
                <Images size={13} aria-hidden /> {showPhotos ? "Hide photos" : `${photos.length} photos`}
              </button>
            ) : photos.length === 0 ? (
              <p className="text-xs text-muted">{r.demo ? "Illustration, no photos" : "No photos from this source"}</p>
            ) : null}
            <span className="sr-only">{unrev.length ? "Unreviewed" : "Reviewed"}</span>
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-ink-2">
          <span className="w-full truncate">{listedLabel(r)}</span>
          {evs.slice(0, 2).map((e) => <ChangeBadge key={e.id} e={e} />)}
          {r.status && r.status.toLowerCase() !== "active" ? <Badge tone="neutral">{r.status}</Badge> : null}
        </div>
        <p className="tabular-nums font-semibold text-ink lg:text-right">{r.price != null ? formatUsd(r.price) : "Price n/a"}</p>
        <div className="min-w-0">{facing ? <Badge tone={facing.tone}>{facing.text}</Badge> : <span className="text-xs text-muted">—</span>}</div>
        <div className="min-w-0">
          {mc ? (
            <button onClick={onExpand} aria-expanded={expanded} className="inline-flex min-h-9 items-center gap-1 rounded-pill border border-line-strong px-2.5 text-xs font-medium text-ink hover:bg-surface-2">
              <Users size={13} aria-hidden /> {matches!.confirmed.length} confirmed · {matches!.potential.length} to verify <ChevronDown size={13} aria-hidden className={expanded ? "rotate-180" : ""} />
            </button>
          ) : (
            <span className="text-xs text-muted">No client fits</span>
          )}
        </div>
        <div className="flex items-center gap-0.5 lg:w-[8.5rem] lg:justify-end">
          <button onClick={onSave} aria-pressed={saved} aria-label={saved ? "Unsave" : "Save"} title={saved ? "Saved" : "Save"} className={iconBtn}>
            {saved ? <BookmarkCheck size={17} className="text-action" /> : <Bookmark size={17} />}
          </button>
          {unrev.length ? (
            <button onClick={onReview} aria-label="Mark reviewed" title="Mark reviewed" className={iconBtn}>
              <CheckCheck size={17} />
            </button>
          ) : null}
          <button onClick={onDismiss} aria-label="Dismiss" title="Dismiss" className={iconBtn}><EyeOff size={17} /></button>
        </div>
      </div>
      {showPhotos && photos.length > 1 ? (
        <div className="border-t border-line-2 bg-surface-2/50 px-4 py-2.5 lg:pl-9">
          <ul className="flex gap-2 overflow-x-auto pb-1" aria-label={`Photos of ${r.address}`}>
            {photos.slice(0, 24).map((u, i) => (
              <li key={u} className="h-28 w-40 shrink-0 overflow-hidden rounded-md border border-line-2 bg-surface">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={u} alt={`Photo ${i + 1} of ${photos.length}, ${r.address}`} loading="lazy" className="h-full w-full object-cover" />
              </li>
            ))}
          </ul>
          {photos.length > 24 ? <p className="mt-1 text-xs text-ink-2">Showing 24 of {photos.length}. All photos are on the listing page.</p> : null}
        </div>
      ) : null}
      {expanded && matches ? (
        <ul className="space-y-1 border-t border-line-2 bg-surface-2/50 px-4 py-2.5 text-sm lg:pl-9">
          {[...matches.confirmed, ...matches.potential].map((h) => (
            <li key={h.profileId} className="flex flex-wrap items-center gap-2">
              <Badge tone={h.match.bucket === "confirmed" ? "confirmed" : "review"}>{h.match.bucket === "confirmed" ? "Confirmed match" : "Needs verification"}</Badge>
              <span className="font-medium text-ink">{h.clientName}</span>
              {h.match.bucket === "potential" ? (
                <span className="text-xs text-ink-2">Unknown: {h.match.unresolved.map((u) => u.label.split(":")[0]).join(", ")}</span>
              ) : null}
              {h.alreadyShared ? <span className="text-xs text-ink-2">Already shared</span> : h.clientId ? <Link href={`/workspace/${h.clientId}`} className="text-xs font-medium text-action hover:underline">Open workspace</Link> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function EventRow({ e, r, reviewed, onReview }: { e: ActivityEvent; r: ListingRecord; reviewed: boolean; onReview: () => void }) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${!reviewed ? "bg-selected/25" : ""}`}>
      <div className="flex min-w-0 items-start gap-2.5">
        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-pill ${!reviewed ? "bg-action" : "bg-transparent"}`} aria-hidden />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <ChangeBadge e={e} />
            {e.type === "status_change" || e.type === "back_on_market" ? <span className="text-xs text-ink-2">{String(e.from)} → {String(e.to)}</span> : null}
            {e.type === "price_change" ? <span className="tabular-nums text-xs text-ink-2">{formatUsd(Number(e.from))} → {formatUsd(Number(e.to))}</span> : null}
            {r.demo ? <span className="text-xs text-muted">fictional</span> : null}
          </div>
          <p className="mt-0.5 truncate font-medium text-ink">{r.address} <span className="font-normal text-ink-2">· {r.city}</span></p>
          <p className="text-xs text-muted">
            {e.atSource === "source" ? fmtDateTime(e.at) : `Observed ${fmtDateTime(e.at)}`} ET · {listedLabel(r)}
          </p>
        </div>
      </div>
      {reviewed ? <span className="text-xs text-muted">Reviewed</span> : <Button size="sm" variant="secondary" onClick={onReview}><CheckCheck size={15} aria-hidden /> Reviewed</Button>}
    </div>
  );
}
