"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Bookmark, CalendarPlus, ChevronLeft, CircleCheck, ThumbsUp, Undo2, X } from "lucide-react";
import type { Property } from "@/domain/property";
import { evaluateMatch } from "@/domain/match";
import { DECISION_LABEL, openTour, type Rating } from "@/domain/shared-workspace";
import { PASS_REASON_LABEL, type PassReason } from "@/domain/feedback";
import {
  REVIEW_DECISION,
  REVIEW_LABEL,
  back,
  currentId,
  includeNew,
  lastStep,
  newSinceStart,
  progress,
  record,
  resumeSession,
  sessionKey,
  startSession,
  undo,
  type ReviewAction,
  type ReviewSession,
} from "@/domain/review";
import { useWorkspace } from "./use-workspace";
import { homeFacts, homeTitle } from "./home-card";
import { RatingInput } from "./rating-stars";
import { PropertyImage } from "@/components/vastu/property-image";
import { useAllProperties } from "@/lib/use-scored";
import { useEvidenceFn } from "@/lib/use-evidence";
import { useNow } from "@/lib/use-matches";
import { formatUsd } from "@/lib/format";
import { useUserState, useHydrated } from "@/components/providers/user-state";
import { useAuth } from "@/components/providers/auth-provider";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState, ErrorState, MatchSummary, Skeleton } from "@/components/ui/status";
import { Card, CardBody } from "@/components/ui/primitives";

const stamp = () => Date.now();
const REASONS: PassReason[] = ["price", "location", "layout", "too_small", "condition", "pool", "stairs", "facing", "other"];

function load(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function save(key: string, s: ReviewSession) {
  try {
    window.localStorage.setItem(key, JSON.stringify(s));
  } catch {
    // storage unavailable: progress still works for this visit
  }
}

/**
 * "Review new homes": one home per screen with Pass / Maybe / Shortlist / Want to see
 * it, an optional 1–5 rating, Back and Undo. Decisions are per person; the queue is
 * fixed for the session and progress survives a reload.
 */
export function ReviewMode({ id }: { id: string }) {
  const hydrated = useHydrated();
  const { workspaces } = useUserState();
  const { user, configured, loading } = useAuth();
  const isDemo = workspaces.some((w) => w.id === id);
  const handle = useWorkspace(id, isDemo ? "demo" : "live");
  const catalog = useAllProperties();
  const evidenceFn = useEvidenceFn();
  const now = useNow();
  const byId = React.useMemo(() => new Map(catalog.map((p) => [p.id, p])), [catalog]);

  const [session, setSession] = React.useState<ReviewSession | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [panel, setPanel] = React.useState<"none" | "pass" | "see">("none");
  const [reasons, setReasons] = React.useState<PassReason[]>([]);
  const [pref, setPref] = React.useState("");
  const [ratingAtShow, setRatingAtShow] = React.useState<Rating | null>(null);

  const ws = handle.ws;
  const me = handle.me;
  const key = ws ? sessionKey(ws.id, me) : null;

  // Start or resume the session once the workspace is available.
  React.useEffect(() => {
    if (!ws || !key || session) return;
    void (async () => {
      await Promise.resolve();
      setSession(resumeSession(load(key), ws, me, stamp()));
    })();
  }, [ws, key, me, session]);

  const update = React.useCallback(
    (s: ReviewSession) => {
      setSession(s);
      if (key) save(key, s);
    },
    [key],
  );

  const cur = session ? currentId(session) : null;
  const home = cur && ws ? ws.sharedHomes.find((h) => h.propertyId === cur) : undefined;

  // Remember this person's rating when a card appears, so Undo can restore it.
  React.useEffect(() => {
    void (async () => {
      await Promise.resolve();
      setRatingAtShow(home?.ratings?.[me] ?? null);
      setPanel("none");
      setReasons([]);
      setPref("");
      setError(null);
    })();
    // only when the card changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur]);

  if (!hydrated || loading || handle.status === "loading" || (ws && !session)) {
    return (
      <div className="container-page max-w-xl space-y-3 py-6">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-72" />
      </div>
    );
  }
  if (!isDemo && !(configured && user)) {
    return (
      <div className="container-page py-8">
        <EmptyState title="Sign in to review homes" body="Reviews are saved to your shared workspace." action={<ButtonLink href={`/sign-in?next=/workspace/${id}/review`}>Sign in</ButtonLink>} />
      </div>
    );
  }
  if (!ws || !handle.backend || !session) {
    return (
      <div className="container-page py-8">
        <ErrorState title="Can't open this workspace" body={handle.error ?? "It may have been removed, or you don't have access."} onRetry={handle.reload} />
      </div>
    );
  }

  const backend = handle.backend;
  const p = progress(session);
  const fresh = newSinceStart(session, ws);
  const property: Property | undefined = home ? byId.get(home.propertyId) : undefined;
  const crit = handle.criteria;
  const match = property && crit && crit.rules.length ? evaluateMatch(crit, evidenceFn(property), { now }) : null;
  const showFacingReason = !!crit && (crit.vastuEnabled || crit.rules.some((r) => r.field === "facing"));
  const undoable = lastStep(session);
  const backHref = `/workspace/${encodeURIComponent(id)}`;

  async function act(action: ReviewAction) {
    if (!home || !session) return;
    setBusy(true);
    setError(null);
    const prevDecision = home.decisions?.[me] ?? null;
    const prevReasons = (home.reasons?.[me] ?? []) as PassReason[];
    let err: string | null = null;
    let tourRequested = false;
    if (action === "pass" || action === "maybe" || action === "shortlist") {
      err = await backend.decide(home.propertyId, REVIEW_DECISION[action], action === "pass" ? reasons : []);
    } else if (action === "see") {
      const existing = openTour(ws!, home.propertyId);
      if (!existing) {
        err = await backend.requestTour(home.propertyId, pref.trim() || undefined);
        tourRequested = !err;
      }
      // Wanting to see a home is a clear "yes": shortlist it unless they already decided.
      if (!err && !prevDecision) err = await backend.decide(home.propertyId, "shortlist", []);
    }
    setBusy(false);
    if (err) return setError(err);
    update(record(session, { action, prevDecision, prevReasons, prevRating: ratingAtShow, tourRequested, at: stamp() }));
  }

  async function doUndo() {
    if (!session) return;
    const { session: s, step } = undo(session);
    if (!step) return;
    setBusy(true);
    setError(null);
    let err: string | null = null;
    if (step.action !== "skip") {
      const h0 = ws!.sharedHomes.find((x) => x.propertyId === step.propertyId);
      if ((h0?.decisions?.[me] ?? null) !== step.prevDecision) err = await backend.decide(step.propertyId, step.prevDecision, step.prevReasons);
    }
    if (!err && step.tourRequested) {
      const t = openTour(ws!, step.propertyId);
      if (t && t.v2Status === "requested" && t.requestedById === me) err = await backend.cancelTour(t.id, "Undone from review");
    }
    const h = ws!.sharedHomes.find((x) => x.propertyId === step.propertyId);
    if (!err && (h?.ratings?.[me] ?? null) !== step.prevRating) err = await backend.rate(step.propertyId, step.prevRating);
    setBusy(false);
    if (err) return setError(err);
    update(s);
  }

  return (
    <div className="container-page max-w-xl py-4 pb-28 md:pb-10">
      <div className="flex items-center justify-between gap-3">
        <Link href={backHref} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink">
          <ArrowLeft size={16} aria-hidden /> Workspace
        </Link>
        {undoable ? (
          <Button variant="ghost" size="sm" disabled={busy} onClick={doUndo}>
            <Undo2 size={15} aria-hidden /> Undo {REVIEW_LABEL[undoable.action].toLowerCase()}
          </Button>
        ) : null}
      </div>

      <h1 className="mt-2 font-display text-2xl font-semibold text-ink">Review homes</h1>
      <div className="mt-2" aria-live="polite">
        <p className="text-sm text-ink-2">
          {p.caughtUp ? `All ${p.total} reviewed` : `${p.done + 1} of ${p.total}`} · {ws.clientName}
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-pill bg-surface-2" aria-hidden>
          <div className="h-full bg-action transition-[width]" style={{ width: `${p.total ? (p.done / p.total) * 100 : 100}%` }} />
        </div>
      </div>

      {fresh.length ? (
        <p className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink-2" role="status">
          {fresh.length} new home{fresh.length === 1 ? "" : "s"} added since you started.
          <button type="button" className="min-h-10 font-semibold text-action hover:underline" onClick={() => update(includeNew(session, ws))}>
            Add to the end
          </button>
        </p>
      ) : null}

      {error ? <p className="mt-3 text-sm text-concern" role="alert">{error}</p> : null}

      {p.caughtUp || !home ? (
        <Card className="mt-6">
          <CardBody className="flex flex-col items-center py-10 text-center">
            <CircleCheck size={36} className="text-confirmed" aria-hidden />
            <h2 className="mt-3 font-display text-xl font-semibold text-ink">All caught up</h2>
            <p className="mt-1 max-w-sm text-sm text-ink-2">
              {p.total ? `You reviewed ${p.total} home${p.total === 1 ? "" : "s"}. ` : "Nothing is waiting on your decision. "}
              New homes your {handle.isAgentSide ? "client" : "agent"} shares will show up here.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <ButtonLink href={backHref}>Back to workspace</ButtonLink>
              {p.total ? (
                <Button variant="secondary" onClick={() => update(startSession(ws, me, stamp()))}>Start a new review</Button>
              ) : null}
            </div>
          </CardBody>
        </Card>
      ) : (
        <article className="mt-4 overflow-hidden rounded-xl border border-line bg-surface" aria-label={homeTitle(home, property).line1}>
          <div className="relative aspect-[16/10] bg-surface-2">
            {property ? (
              <PropertyImage imageKey={property.heroImage || property.id} url={/^https?:\/\//.test(property.heroImage) ? property.heroImage : undefined} alt={homeTitle(home, property).line1} />
            ) : (
              <div className="grid h-full place-items-center text-sm text-muted">No photo provided</div>
            )}
            {property?.isDemo ? (
              <span className="absolute left-3 top-3 rounded-pill bg-ink/80 px-2.5 py-1 text-xs font-medium text-canvas">Fictional sample</span>
            ) : null}
          </div>
          <div className="p-4 sm:p-5">
            <p className="tabular-nums font-display text-2xl font-semibold text-ink">
              {property?.price != null ? formatUsd(property.price) : home.external?.price != null ? formatUsd(home.external.price) : "Price not provided"}
            </p>
            <p className="font-medium text-ink">{homeTitle(home, property).line1}</p>
            <p className="text-sm text-ink-2">
              {homeTitle(home, property).line2} · {homeFacts(home, property)}
            </p>
            {match ? <MatchSummary match={match} className="mt-3" /> : null}
            {home.decisions?.[me] ? <p className="mt-2 text-xs text-ink-2">Your current decision: {DECISION_LABEL[home.decisions[me]!]}</p> : null}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line-2 pt-3">
              <RatingInput value={home.ratings?.[me]} onChange={(v) => void backend.rate(home.propertyId, v)} disabled={busy} label="Your rating (optional)" />
              <Link href={`/property/${encodeURIComponent(home.propertyId)}`} className="inline-flex min-h-10 items-center text-sm font-medium text-action hover:underline">
                Full details
              </Link>
            </div>
          </div>
        </article>
      )}

      {!p.caughtUp && home ? (
        <div className="fixed inset-x-0 bottom-16 z-30 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur md:static md:mt-4 md:border-0 md:bg-transparent md:p-0">
          {panel === "pass" ? (
            <div className="mx-auto max-w-xl">
              <p className="text-sm font-medium text-ink">Why pass? <span className="font-normal text-muted">(optional)</span></p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {REASONS.filter((r) => r !== "facing" || showFacingReason).map((r) => {
                  const on = reasons.includes(r);
                  return (
                    <button key={r} type="button" aria-pressed={on} onClick={() => setReasons((x) => (on ? x.filter((y) => y !== r) : [...x, r]))} className={`min-h-9 rounded-pill border px-3 text-sm ${on ? "border-forest bg-sage-soft text-forest" : "border-line text-ink-2"}`}>
                      {PASS_REASON_LABEL[r]}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex gap-2">
                <Button className="flex-1" disabled={busy} onClick={() => act("pass")}>Pass{reasons.length ? "" : " without a reason"}</Button>
                <Button variant="ghost" onClick={() => setPanel("none")}>Cancel</Button>
              </div>
            </div>
          ) : panel === "see" ? (
            <div className="mx-auto max-w-xl">
              {openTour(ws, home.propertyId) ? (
                <p className="text-sm text-ink-2">A tour is already {openTour(ws, home.propertyId)!.v2Status === "scheduled" ? "scheduled" : "requested"} for this home.</p>
              ) : (
                <>
                  <p className="text-sm font-medium text-ink">Ask to see this home</p>
                  <p className="text-xs text-muted">This sends a tour request. It isn&apos;t booked until your agent confirms a time.</p>
                  <label className="mt-2 block text-xs text-ink-2">
                    When works for you? (optional)
                    <input value={pref} onChange={(e) => setPref(e.target.value.slice(0, 140))} placeholder="e.g. Saturday morning" className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base" />
                  </label>
                </>
              )}
              <div className="mt-3 flex gap-2">
                <Button className="flex-1" disabled={busy} onClick={() => act("see")}>
                  {openTour(ws, home.propertyId) ? "Continue" : "Send tour request"}
                </Button>
                <Button variant="ghost" onClick={() => setPanel("none")}>Cancel</Button>
              </div>
            </div>
          ) : (
            <div className="mx-auto grid max-w-xl grid-cols-4 gap-2">
              <ReviewButton label="Pass" icon={<X size={18} aria-hidden />} disabled={busy} onClick={() => setPanel("pass")} />
              <ReviewButton label="Maybe" icon={<ThumbsUp size={18} aria-hidden />} disabled={busy} onClick={() => act("maybe")} />
              <ReviewButton label="Shortlist" icon={<Bookmark size={18} aria-hidden />} disabled={busy} onClick={() => act("shortlist")} />
              <ReviewButton label="Want to see" icon={<CalendarPlus size={18} aria-hidden />} disabled={busy} onClick={() => setPanel("see")} />
              <div className="col-span-4 flex justify-between">
                <Button variant="ghost" size="sm" disabled={busy || session.pos === 0} onClick={() => update(back(session))}>
                  <ChevronLeft size={15} aria-hidden /> Previous
                </Button>
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => act("skip")}>
                  Skip for now
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function ReviewButton({ label, icon, onClick, disabled }: { label: string; icon: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg border border-line-strong bg-surface text-xs font-semibold text-ink hover:bg-surface-2 disabled:opacity-50"
    >
      {icon}
      {label}
    </button>
  );
}
