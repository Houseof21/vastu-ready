"use client";

import { activityQuery } from "@/lib/demo-anchor";
import { useYouLabel } from "./viewer";
import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { GitCompare, Layers, Plus, UserPlus, Users } from "lucide-react";
import { reviewCandidates } from "@/domain/review";
import Link from "next/link";
import type { Workspace } from "@/domain/workspace";
import type { Property } from "@/domain/property";
import type { SearchCriteria } from "@/domain/criteria";
import { evaluateMatch, type MatchResult } from "@/domain/match";
import {
  WORKSPACE_TABS,
  addedByMatches,
  inTab,
  participantsOf,
  sortHomes,
  tabCounts,
  unreadCounts,
  type AddedByFilter,
  type WorkspaceSort,
  type WorkspaceTab,
} from "@/domain/shared-workspace";
import type { WorkspaceBackend } from "@/lib/workspace-backend";
import { useAllProperties } from "@/lib/use-scored";
import { useEvidenceFn } from "@/lib/use-evidence";
import { useNow } from "@/lib/use-matches";
import { useUserState } from "@/components/providers/user-state";
import { Button } from "@/components/ui/button";
import { EmptyState, Initials } from "@/components/ui/status";
import { HomeListItem } from "./home-card";
import { HomeDetail } from "./home-detail";
import { AddHomeDialog } from "./add-home-dialog";
import { cn } from "@/lib/cn";

const ADDED_BY: { key: AddedByFilter; label: string }[] = [
  { key: "anyone", label: "Anyone" },
  { key: "me", label: "Added by me" },
  { key: "agent", label: "Added by agent" },
  { key: "household", label: "Added by buyers" },
  { key: "suggested", label: "Suggested matches" },
];
const SORTS: { key: WorkspaceSort; label: string }[] = [
  { key: "activity", label: "Latest activity" },
  { key: "shared", label: "Date added here" },
  { key: "listed", label: "Listing date" },
];

/**
 * The shared home-shopping workspace (design spec §5A): the buyer's default space
 * and a primary agent work area. Same layout for both sides; agent-only controls
 * appear only for the agent.
 */
export function SharedWorkspace({
  ws,
  me,
  backend,
  criteria,
  mode,
  inviteHref,
  realtime = false,
}: {
  ws: Workspace;
  me: string;
  backend: WorkspaceBackend;
  criteria: SearchCriteria | null;
  mode: "demo" | "live";
  inviteHref?: string;
  realtime?: boolean;
}) {
  const you = useYouLabel();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const catalog = useAllProperties();
  const evidenceFn = useEvidenceFn();
  const now = useNow();
  const { setCompareList } = useCompareList();
  const byId = React.useMemo(() => new Map(catalog.map((p) => [p.id, p])), [catalog]);

  const tab = (WORKSPACE_TABS.some((t) => t.key === params.get("tab")) ? params.get("tab") : "all") as WorkspaceTab;
  const selectedId = params.get("home");
  const [addedBy, setAddedBy] = React.useState<AddedByFilter>("anyone");
  const [sort, setSort] = React.useState<WorkspaceSort>("activity");
  const [adding, setAdding] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  // Read cursor captured when a home is opened, so "New" markers survive the mark-as-read.
  const [opened, setOpened] = React.useState<{ id: string | null; cursor: number }>({ id: null, cursor: 0 });

  const setParam = React.useCallback(
    (patch: Record<string, string | null>) => {
      const sp = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) sp.delete(k);
        else sp.set(k, v);
      }
      const q = sp.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const fit = React.useCallback(
    (p?: Property): MatchResult | null => (p && criteria && criteria.rules.length ? evaluateMatch(criteria, evidenceFn(p), { now }) : null),
    [criteria, evidenceFn, now],
  );

  const counts = tabCounts(ws, me);
  const toReview = reviewCandidates(ws, me).length;
  const unread = unreadCounts(ws, me);
  const listedMap = useListedAt(sort === "listed", mode);
  const listedAt = (id: string) => listedMap[id];
  const homes = sortHomes(
    ws.sharedHomes.filter((h) => inTab(ws, h, me, tab) && addedByMatches(h, me, addedBy)),
    sort,
    listedAt,
  );
  const selected = selectedId ? ws.sharedHomes.find((h) => h.propertyId === selectedId) : undefined;
  const people = participantsOf(ws);

  // Opening a home marks its activity read for this participant only.
  const unreadForSelected = selected ? unread.byHome[selected.propertyId] ?? 0 : 0;
  if (selected && opened.id !== selected.propertyId) {
    const rs = ws.readState?.[me];
    setOpened({ id: selected.propertyId, cursor: Math.max(rs?.all ?? 0, rs?.homes?.[selected.propertyId] ?? 0) });
  }
  React.useEffect(() => {
    if (selected && unreadForSelected > 0) void backend.markRead(selected.propertyId);
  }, [selected?.propertyId]); // eslint-disable-line react-hooks/exhaustive-deps

  const title = me === "agent" ? ws.clientName : `Home search with ${ws.realtorName}`;

  return (
    <div className="min-w-0">
      {/* Sticky context header */}
      <div className="-mx-4 border-b border-line bg-canvas/95 px-4 pb-3 pt-4 backdrop-blur md:sticky md:top-16 md:z-30 md:-mx-6 md:px-6 xl:-mx-8 xl:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-ink-2">Shared workspace{mode === "demo" ? " · demo (saved in this browser)" : realtime ? " · live updates on" : " · refreshes every minute"}</p>
            <h1 className="truncate font-display text-2xl font-semibold tracking-tight text-ink md:text-[1.75rem]">{title}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex -space-x-1.5" aria-label={`Participants: ${people.map((p) => you(p.id === me, p.name)).join(", ")}`}>
              {people.map((p) => (
                <Initials key={p.id} name={you(p.id === me, p.name)} title={`${you(p.id === me, p.name)} (${p.role === "agent" ? "agent" : "buyer"})`} className="h-8 w-8 ring-2 ring-canvas" />
              ))}
            </div>
            {unread.total ? <span className="rounded-pill bg-selected px-2.5 py-1 text-xs font-semibold text-selected-text">{unread.total} unread</span> : null}
            {mode === "live" ? (
              <label className="inline-flex min-h-11 items-center gap-2 rounded-sm px-2 text-xs text-ink-2 md:min-h-10" title="Sends a short “new activity” email with a link — never listing details. Only if email is set up for this app.">
                <input
                  type="checkbox"
                  checked={!!ws.notifyPrefs?.[me]?.email}
                  onChange={(e) => void backend.setPrefs({ email: e.target.checked })}
                  className="h-4 w-4 accent-[var(--vr-action)]"
                />
                Email me about new activity
              </label>
            ) : null}
            {inviteHref ? (
              <Link href={inviteHref} className="inline-flex min-h-11 items-center gap-1.5 rounded-sm border border-line-strong bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-2 md:min-h-10">
                <UserPlus size={16} aria-hidden /> Invite
              </Link>
            ) : null}
            {toReview > 0 ? (
              <Link
                href={`/workspace/${encodeURIComponent(ws.id)}/review`}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-sm border border-action bg-selected px-3 text-sm font-semibold text-selected-text hover:bg-sage md:min-h-10"
              >
                <Layers size={16} aria-hidden /> Review {toReview} home{toReview === 1 ? "" : "s"}
              </Link>
            ) : null}
            {ws.sharedHomes.length >= 2 ? (
              <Link
                href="/compare"
                onClick={() => setCompareList(homes.filter((h) => byId.has(h.propertyId)).map((h) => h.propertyId))}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-sm border border-line-strong bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-2 md:min-h-10"
              >
                <GitCompare size={16} aria-hidden /> Compare
              </Link>
            ) : null}
            <Button onClick={() => setAdding(true)} size="sm">
              <Plus size={16} aria-hidden /> Add a home
            </Button>
          </div>
        </div>
        <div role="tablist" aria-label="Filter homes by status" className="-mx-1 mt-3 flex gap-1 overflow-x-auto px-1 pb-0.5">
          {WORKSPACE_TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              type="button"
              aria-selected={tab === t.key}
              onClick={() => setParam({ tab: t.key === "all" ? null : t.key })}
              className={cn(
                "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-pill border px-3 text-sm font-medium",
                tab === t.key ? "border-action bg-selected text-selected-text" : "border-line bg-surface text-ink-2 hover:text-ink",
              )}
            >
              {t.label}
              <span className="tabular-nums text-xs opacity-80">{counts[t.key]}</span>
            </button>
          ))}
        </div>
      </div>

      {notice ? (
        <p role="status" className="mt-3 rounded-sm bg-estimated-soft px-3 py-2 text-sm text-estimated">
          {notice}
        </p>
      ) : null}

      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(22rem,30rem)_minmax(0,1fr)]">
        {/* List */}
        <div className={cn("min-w-0", selected && "max-lg:hidden")}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <label className="text-xs text-ink-2">
              <span className="sr-only">Who added</span>
              <select value={addedBy} onChange={(e) => setAddedBy(e.target.value as AddedByFilter)} className="h-10 rounded-sm border border-line-strong bg-surface px-2 text-sm text-ink">
                {ADDED_BY.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="ml-auto flex items-center gap-1.5 text-xs text-ink-2">
              Sort
              <select value={sort} onChange={(e) => setSort(e.target.value as WorkspaceSort)} className="h-10 rounded-sm border border-line-strong bg-surface px-2 text-sm text-ink">
                {SORTS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="sr-only" aria-live="polite">
            {homes.length} {homes.length === 1 ? "home" : "homes"} shown
          </p>
          {homes.length === 0 ? (
            <EmptyState
              icon={<Users size={20} />}
              title={ws.sharedHomes.length === 0 ? "No homes here yet" : "Nothing in this view"}
              body={
                ws.sharedHomes.length === 0
                  ? "Add a home you found, or share one from Discover. Everyone in this workspace can rate it, ask questions and request a tour — no more emailing links."
                  : "Try another tab or filter."
              }
              action={
                ws.sharedHomes.length === 0 ? (
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button size="sm" onClick={() => setAdding(true)}>
                      <Plus size={16} aria-hidden /> Add a home
                    </Button>
                    <Link href="/feed" className="inline-flex min-h-11 items-center rounded-sm border border-line-strong px-3 text-sm font-medium text-ink hover:bg-surface-2 md:min-h-9">
                      Go to Discover
                    </Link>
                  </div>
                ) : null
              }
            />
          ) : (
            <ul className="space-y-2">
              {homes.map((h) => (
                <li key={h.propertyId}>
                  <HomeListItem
                    ws={ws}
                    h={h}
                    property={byId.get(h.propertyId)}
                    match={fit(byId.get(h.propertyId))}
                    me={me}
                    now={now}
                    selected={h.propertyId === selectedId}
                    unread={unread.byHome[h.propertyId] ?? 0}
                    onOpen={() => setParam({ home: h.propertyId })}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Detail / conversation */}
        <div className={cn("min-w-0", !selected && "max-lg:hidden")}>
          {selected ? (
            <div className="lg:sticky lg:top-[11.5rem] lg:max-h-[calc(100dvh-12.5rem)] lg:overflow-y-auto lg:pr-1">
              <HomeDetail
                key={selected.propertyId}
                now={now}
                ws={ws}
                h={selected}
                property={byId.get(selected.propertyId)}
                match={fit(byId.get(selected.propertyId))}
                me={me}
                backend={backend}
                unreadSince={opened.cursor}
                onBack={() => setParam({ home: null })}
              />
            </div>
          ) : (
            <div className="hidden h-full min-h-64 place-items-center rounded-lg border border-dashed border-line p-8 text-center text-sm text-ink-2 lg:grid">
              Select a home to see everyone&apos;s feedback, the tour status and the conversation.
            </div>
          )}
        </div>
      </div>

      <AddHomeDialog
        open={adding}
        onClose={() => setAdding(false)}
        ws={ws}
        catalog={catalog}
        onAdd={async (input) => {
          const r = await backend.addHome(input);
          if (!r.error && r.propertyId) {
            setNotice(r.status === "existing" ? "That home is already in this workspace — opened it for you." : null);
            setParam({ home: r.propertyId, tab: null });
          }
          return r;
        }}
      />
    </div>
  );
}

/**
 * On-market dates come from the listing activity feed (with precision); they're
 * fetched only when someone sorts by listing date. Unknown dates sort last.
 */
function useListedAt(enabled: boolean, mode: "demo" | "live"): Record<string, number> {
  const [map, setMap] = React.useState<Record<string, number>>({});
  React.useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetch(`/api/hot-sheet/activity?${activityQuery(mode)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { records?: { propertyId: string | null; listedAt: { value: number | null; precision: string } }[] } | null) => {
        if (!alive || !j?.records) return;
        const m: Record<string, number> = {};
        for (const r of j.records) if (r.propertyId && r.listedAt.value != null && r.listedAt.precision !== "unknown") m[r.propertyId] = r.listedAt.value;
        setMap(m);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [enabled, mode]);
  return map;
}

function useCompareList() {
  const s = useUserState();
  return {
    setCompareList: (ids: string[]) => {
      s.clearCompare();
      ids.slice(0, 4).forEach((id) => s.toggleCompare(id));
    },
  };
}
