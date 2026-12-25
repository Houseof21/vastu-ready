"use client";

import { useYouLabel } from "./viewer";
import * as React from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, ArrowLeft, CalendarCheck2, CalendarX2, ExternalLink, Eye, Lock, Pencil, Reply, ThumbsUp, Trash2, Undo2, X, Bookmark, BellOff, Bell } from "lucide-react";
import type { SharedHome, Workspace } from "@/domain/workspace";
import type { Property } from "@/domain/property";
import type { MatchResult } from "@/domain/match";
import { PASS_REASON_LABEL, type PassReason } from "@/domain/feedback";
import {
  DECISION_LABEL,
  TOUR_STATUS_V2_LABEL,
  householdDisagreement,
  isAgent,
  openTour,
  participant,
  participantsOf,
  type Decision,
  type Rating,
  type ThreadComment,
} from "@/domain/shared-workspace";
import type { WorkspaceBackend } from "@/lib/workspace-backend";
import { PropertyImage } from "@/components/vastu/property-image";
import { Button } from "@/components/ui/button";
import { ErrorState, Initials, MatchSummary, relativeTime } from "@/components/ui/status";
import { RatingInput, RatingReadout } from "./rating-stars";
import { formatWhen, homeFacts, homeTitle } from "./home-card";
import { formatPreferredTimes, formatUsd } from "@/lib/format";
import { cn } from "@/lib/cn";

function useAction() {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const run = React.useCallback(async (fn: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    const e = await fn();
    setBusy(false);
    if (e) setError(e);
    return !e;
  }, []);
  return { busy, error, run, clear: () => setError(null) };
}

function DecisionButton({ active, onClick, icon, children, disabled }: { active: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-sm border px-3 text-sm font-medium transition-colors disabled:opacity-50 md:min-h-10",
        active ? "border-action bg-selected text-selected-text" : "border-line-strong bg-surface text-ink hover:bg-surface-2",
      )}
    >
      {icon}
      {children}
    </button>
  );
}

function PassPanel({ initial, onConfirm, onCancel, busy }: { initial: PassReason[]; onConfirm: (r: PassReason[]) => void; onCancel: () => void; busy: boolean }) {
  const [rs, setRs] = React.useState<PassReason[]>(initial);
  return (
    <div className="mt-3 rounded-sm border border-line bg-surface-2 p-3">
      <p className="text-sm font-medium text-ink">Why pass? (optional)</p>
      <p className="text-xs text-ink-2">Only hides it for you. Others in the workspace still see it, and you can undo.</p>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Pass reasons">
        {(Object.keys(PASS_REASON_LABEL) as PassReason[]).map((r) => {
          const on = rs.includes(r);
          return (
            <button
              key={r}
              type="button"
              aria-pressed={on}
              onClick={() => setRs(on ? rs.filter((x) => x !== r) : [...rs, r])}
              className={cn("min-h-9 rounded-pill border px-3 text-xs font-medium", on ? "border-action bg-selected text-selected-text" : "border-line bg-surface text-ink-2 hover:text-ink")}
            >
              {PASS_REASON_LABEL[r]}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={() => onConfirm(rs)} disabled={busy}>
          Pass on this home
        </Button>
        <Button size="sm" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function Message({
  c,
  me,
  replies,
  onReply,
  onEdit,
  onDelete,
  unreadSince,
  now,
}: {
  c: ThreadComment;
  me: string;
  replies: ThreadComment[];
  onReply: (c: ThreadComment) => void;
  onEdit: (c: ThreadComment, text: string) => Promise<boolean>;
  onDelete: (c: ThreadComment) => void;
  unreadSince: number;
  now: number;
}) {
  const you = useYouLabel();
  const [editing, setEditing] = React.useState(false);
  const [text, setText] = React.useState(c.text);
  const mine = c.authorId === me;
  const isNew = !mine && c.at > unreadSince;
  return (
    <li className="py-2.5">
      <div className="flex gap-2.5">
        <Initials name={you(mine, c.authorName)} />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-ink-2">
            <span className="font-semibold text-ink">{you(mine, c.authorName)}</span> · {relativeTime(c.at, now)}
            {c.editedAt && !c.deletedAt ? " · edited" : ""}
            {isNew ? <span className="ml-1.5 rounded-pill bg-action px-1.5 text-[0.65rem] font-semibold text-on-action">New</span> : null}
          </p>
          {c.deletedAt ? (
            <p className="mt-0.5 text-sm italic text-muted">Message deleted</p>
          ) : editing ? (
            <form
              className="mt-1"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await onEdit(c, text)) setEditing(false);
              }}
            >
              <label className="sr-only" htmlFor={`edit-${c.id}`}>
                Edit message
              </label>
              <textarea id={`edit-${c.id}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={2} className="w-full rounded-sm border border-line-strong bg-surface p-2 text-sm" />
              <div className="mt-1 flex gap-2">
                <Button size="sm" type="submit">
                  Save
                </Button>
                <Button size="sm" variant="secondary" type="button" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-ink">{c.text}</p>
          )}
          {!c.deletedAt && !editing ? (
            <div className="mt-0.5 flex gap-1">
              <button type="button" onClick={() => onReply(c)} className="inline-flex min-h-8 items-center gap-1 rounded-sm px-1.5 text-xs text-ink-2 hover:bg-surface-2 hover:text-ink">
                <Reply size={13} aria-hidden /> Reply
              </button>
              {mine ? (
                <>
                  <button type="button" onClick={() => setEditing(true)} className="inline-flex min-h-8 items-center gap-1 rounded-sm px-1.5 text-xs text-ink-2 hover:bg-surface-2 hover:text-ink">
                    <Pencil size={13} aria-hidden /> Edit
                  </button>
                  <button type="button" onClick={() => onDelete(c)} className="inline-flex min-h-8 items-center gap-1 rounded-sm px-1.5 text-xs text-ink-2 hover:bg-surface-2 hover:text-fail">
                    <Trash2 size={13} aria-hidden /> Delete
                  </button>
                </>
              ) : null}
            </div>
          ) : null}
          {replies.length ? (
            <ul className="mt-1 border-l-2 border-line-2 pl-3">
              {replies.map((r) => (
                <Message key={r.id} c={r} me={me} replies={[]} onReply={() => onReply(c)} onEdit={onEdit} onDelete={onDelete} unreadSince={unreadSince} now={now} />
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function HomeDetail({
  ws,
  h,
  property,
  match,
  me,
  backend,
  onBack,
  unreadSince,
  now,
}: {
  ws: Workspace;
  h: SharedHome;
  property?: Property;
  match: MatchResult | null;
  me: string;
  backend: WorkspaceBackend;
  onBack?: () => void;
  unreadSince: number;
  now: number;
}) {
  const you = useYouLabel();
  const act = useAction();
  const agent = isAgent(me);
  const t = homeTitle(h, property);
  const people = participantsOf(ws);
  const myDecision = h.decisions?.[me];
  const tour = openTour(ws, h.propertyId);
  const pastTours = ws.tours.filter((x) => x.propertyId === h.propertyId && x.id !== tour?.id).sort((a, b) => b.at - a.at);
  const [passing, setPassing] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const [replyTo, setReplyTo] = React.useState<ThreadComment | null>(null);
  const [pref, setPref] = React.useState("");
  const [when, setWhen] = React.useState("");
  const [confirmNote, setConfirmNote] = React.useState("");
  const [cancelNote, setCancelNote] = React.useState("");
  const muted = ws.notifyPrefs?.[me]?.muted ?? [];
  const isMuted = muted.includes(h.propertyId);
  const assessment = ws.privateAssessments?.[h.propertyId];
  const [aNote, setANote] = React.useState(assessment?.note ?? "");
  const thread = h.thread ?? [];
  const roots = thread.filter((c) => !c.parentId);
  const composer = React.useRef<HTMLTextAreaElement>(null);
  const price = property?.price ?? h.external?.price;

  const decideTo = (d: Decision | null, rs: PassReason[] = []) => act.run(() => backend.decide(h.propertyId, d, rs));

  return (
    <article aria-labelledby="home-detail-title" className="flex min-h-0 flex-col">
      {onBack ? (
        <button type="button" onClick={onBack} className="mb-3 inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-medium text-ink-2 hover:text-ink lg:hidden">
          <ArrowLeft size={16} aria-hidden /> Active homes
        </button>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="aspect-[16/10] max-h-64 w-full bg-surface-2">
          {property ? (
            <PropertyImage imageKey={property.heroImage || property.id} url={/^https?:\/\//.test(property.heroImage) ? property.heroImage : undefined} alt={`Illustration for ${t.line1}`} rounded="rounded-none" />
          ) : (
            <div className="grid h-full place-items-center text-sm text-muted">No photo — added by address</div>
          )}
        </div>
        <div className="p-4 md:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="tabular-nums text-2xl font-semibold text-ink">{price != null ? formatUsd(price) : "Price not provided"}</p>
              <h2 id="home-detail-title" className="text-base font-semibold text-ink">
                {t.line1}
              </h2>
              <p className="text-sm text-ink-2">
                {t.line2} · {homeFacts(h, property)}
              </p>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => act.run(() => backend.setPrefs({ muted: isMuted ? muted.filter((m) => m !== h.propertyId) : [...muted, h.propertyId] }))}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-sm border border-line px-2.5 text-xs font-medium text-ink-2 hover:bg-surface-2"
                aria-pressed={isMuted}
              >
                {isMuted ? <BellOff size={15} aria-hidden /> : <Bell size={15} aria-hidden />}
                {isMuted ? "Muted" : "Mute"}
              </button>
              {property ? (
                <Link href={`/property/${property.id}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-sm border border-line px-2.5 text-xs font-medium text-ink hover:bg-surface-2">
                  <Eye size={15} aria-hidden /> Full report
                </Link>
              ) : null}
            </div>
          </div>
          {h.external?.url ? (
            <p className="mt-2 text-xs text-ink-2">
              Reference link (not verified):{" "}
              <a href={h.external.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 font-medium text-action underline-offset-2 hover:underline">
                {new URL(h.external.url).hostname} <ExternalLink size={12} aria-hidden />
              </a>
            </p>
          ) : null}
          {h.external ? <p className="mt-1 text-xs text-muted">Facts for this home were typed in by a participant and haven&apos;t been verified.</p> : null}
          <div className="mt-3">{match ? <MatchSummary match={match} max={3} /> : <p className="text-xs text-muted">{property ? "Set requirements to see how this home fits." : "Fit can't be checked for a home added by address."}</p>}</div>
          {h.note ? (
            <p className="mt-3 rounded-sm bg-surface-2 px-3 py-2 text-sm text-ink">
              <span className="font-medium">{participant(ws, h.addedById ?? "")?.name ?? "Someone"}&apos;s note:</span> {h.note}
            </p>
          ) : null}
          {householdDisagreement(ws, h) ? (
            <p className="mt-3 rounded-sm bg-review-soft px-3 py-2 text-sm text-review">The household disagrees on this home. It stays here until you decide together.</p>
          ) : null}
        </div>
      </div>

      {/* Your response */}
      <section aria-label="Your response" className="mt-4 rounded-lg border border-line bg-surface p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">{agent ? "Your rating" : "Your take"}</h3>
          <RatingInput value={h.ratings?.[me]} onChange={(v: Rating | null) => act.run(() => backend.rate(h.propertyId, v))} disabled={act.busy} />
        </div>
        {!agent ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <DecisionButton active={myDecision === "interested"} disabled={act.busy} onClick={() => decideTo(myDecision === "interested" ? null : "interested")} icon={<ThumbsUp size={16} aria-hidden />}>
              Interested
            </DecisionButton>
            <DecisionButton active={myDecision === "shortlist"} disabled={act.busy} onClick={() => decideTo(myDecision === "shortlist" ? null : "shortlist")} icon={<Bookmark size={16} aria-hidden />}>
              Shortlist
            </DecisionButton>
            {myDecision === "pass" ? (
              <DecisionButton active disabled={act.busy} onClick={() => decideTo(null)} icon={<Undo2 size={16} aria-hidden />}>
                Passed — undo
              </DecisionButton>
            ) : (
              <DecisionButton active={false} disabled={act.busy} onClick={() => setPassing(true)} icon={<X size={16} aria-hidden />}>
                Pass
              </DecisionButton>
            )}
          </div>
        ) : null}
        {passing ? (
          <PassPanel
            initial={h.reasons?.[me] ?? []}
            busy={act.busy}
            onCancel={() => setPassing(false)}
            onConfirm={async (rs) => {
              if (await decideTo("pass", rs)) setPassing(false);
            }}
          />
        ) : null}
        <div className="mt-4 border-t border-line-2 pt-3">
          <p className="text-xs font-medium text-ink-2">Everyone&apos;s feedback (shown separately, never averaged)</p>
          <ul className="mt-1.5 space-y-1">
            {people.map((p) => {
              const d = h.decisions?.[p.id];
              const rs = h.reasons?.[p.id];
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm">
                  <RatingReadout name={you(p.id === me, p.name)} value={h.ratings?.[p.id]} />
                  <span className="text-xs text-ink-2">{d ? DECISION_LABEL[d] : p.role === "agent" ? "" : "No decision yet"}</span>
                  {rs?.length ? <span className="text-xs text-muted">({rs.map((r) => PASS_REASON_LABEL[r]).join(", ")})</span> : null}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* Tours */}
      <section aria-label="Tour" className="mt-4 rounded-lg border border-line bg-surface p-4 md:p-5">
        <h3 className="text-sm font-semibold text-ink">Tour</h3>
        {!tour ? (
          <form
            className="mt-2 flex flex-wrap items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await act.run(() => backend.requestTour(h.propertyId, pref))) setPref("");
            }}
          >
            <label className="min-w-[12rem] flex-1 text-xs text-ink-2">
              {agent ? "Suggested times (optional)" : "When works for you? (optional)"}
              <input value={pref} onChange={(e) => setPref(e.target.value)} maxLength={200} placeholder="e.g. Saturday morning" className="mt-1 h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-sm text-ink md:h-10" />
            </label>
            <Button type="submit" size="sm" variant={agent ? "secondary" : "primary"} disabled={act.busy}>
              <CalendarCheck2 size={16} aria-hidden /> {agent ? "Suggest a tour" : "Want to see it"}
            </Button>
          </form>
        ) : (
          <div className="mt-2 space-y-3">
            <p className="text-sm">
              <span className={cn("rounded-pill px-2 py-0.5 text-xs font-semibold", tour.v2Status === "scheduled" ? "bg-confirmed-soft text-confirmed" : "bg-estimated-soft text-estimated")}>
                {TOUR_STATUS_V2_LABEL[tour.v2Status!]}
              </span>
              <span className="ml-2 text-ink-2">
                {tour.v2Status === "scheduled" && tour.scheduledFor
                  ? formatWhen(tour.scheduledFor)
                  : `by ${participant(ws, tour.requestedById ?? "")?.name ?? "someone"}${tour.preferredTimes ? ` · prefers “${formatPreferredTimes(tour.preferredTimes)}”` : ""} · not booked yet`}
              </span>
            </p>
            {agent && tour.v2Status !== "scheduled" ? (
              <form
                className="grid gap-2 rounded-sm border border-line-2 bg-surface-2 p-3 sm:grid-cols-[auto_1fr_auto] sm:items-end"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await act.run(() => backend.scheduleTour(tour.id, when, confirmNote))) {
                    setWhen("");
                    setConfirmNote("");
                  }
                }}
              >
                <label className="text-xs text-ink-2">
                  Confirmed date &amp; time
                  <input type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} className="mt-1 block h-11 rounded-sm border border-line-strong bg-surface px-2 text-sm text-ink md:h-10" />
                </label>
                <label className="text-xs text-ink-2">
                  Note (optional)
                  <input value={confirmNote} onChange={(e) => setConfirmNote(e.target.value)} maxLength={200} placeholder="Confirmed with listing agent" className="mt-1 h-11 w-full rounded-sm border border-line-strong bg-surface px-2 text-sm text-ink md:h-10" />
                </label>
                <Button type="submit" size="sm" disabled={act.busy || !when}>
                  Mark as scheduled
                </Button>
                <p className="text-xs text-muted sm:col-span-3">Only schedule once the appointment is actually confirmed with the listing side. Both of you will see it.</p>
              </form>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {agent && tour.v2Status === "scheduled" ? (
                <Button size="sm" variant="secondary" disabled={act.busy} onClick={() => act.run(() => backend.completeTour(tour.id))}>
                  Mark as toured
                </Button>
              ) : null}
              <label className="sr-only" htmlFor="cancel-note">
                Reason for cancelling (optional)
              </label>
              <input id="cancel-note" value={cancelNote} onChange={(e) => setCancelNote(e.target.value)} maxLength={200} placeholder="Reason (optional)" className="h-11 min-w-0 flex-1 rounded-sm border border-line bg-surface px-2 text-sm md:h-9" />
              <Button size="sm" variant="secondary" disabled={act.busy} onClick={() => act.run(() => backend.cancelTour(tour.id, cancelNote))}>
                <CalendarX2 size={16} aria-hidden /> {tour.v2Status === "scheduled" ? "Cancel tour" : "Withdraw request"}
              </Button>
            </div>
          </div>
        )}
        {[tour, ...pastTours].filter(Boolean).some((x) => (x!.history ?? []).length) ? (
          <details className="mt-3 text-xs text-ink-2">
            <summary className="cursor-pointer select-none font-medium">Tour history</summary>
            <ul className="mt-1 space-y-0.5">
              {[tour, ...pastTours]
                .filter(Boolean)
                .flatMap((x) => (x!.history ?? []).map((e, i) => ({ ...e, k: `${x!.id}-${i}` })))
                .sort((a, b) => b.at - a.at)
                .map((e) => (
                  <li key={e.k}>
                    {new Date(e.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} — {participant(ws, e.byId)?.name ?? "Someone"}: {TOUR_STATUS_V2_LABEL[e.to]}
                    {e.scheduledFor ? ` for ${formatWhen(e.scheduledFor)}` : ""}
                    {e.note ? ` (“${e.note}”)` : ""}
                  </li>
                ))}
            </ul>
          </details>
        ) : null}
      </section>

      {act.error ? (
        <div className="mt-3">
          <ErrorState title="That didn't go through" body={act.error} />
        </div>
      ) : null}

      {/* Conversation */}
      <section aria-label="Conversation about this home" className="mt-4 rounded-lg border border-line bg-surface p-4 md:p-5">
        <h3 className="text-sm font-semibold text-ink">Conversation</h3>
        <p className="text-xs text-muted">Visible to everyone in this workspace.</p>
        {roots.length ? (
          <ul className="mt-1 divide-y divide-line-2">
            {roots.map((c) => (
              <Message
                key={c.id}
                c={c}
                me={me}
                unreadSince={unreadSince}
                now={now}
                replies={thread.filter((r) => r.parentId === c.id)}
                onReply={(target) => {
                  setReplyTo(target);
                  composer.current?.focus();
                }}
                onEdit={(target, text) => act.run(() => backend.editComment(h.propertyId, target.id, text))}
                onDelete={(target) => act.run(() => backend.deleteComment(h.propertyId, target.id))}
              />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-2">No messages yet. Ask a question or share what you noticed.</p>
        )}
        <form
          className="mt-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            if (await act.run(() => backend.comment(h.propertyId, draft, replyTo?.id))) {
              setDraft("");
              setReplyTo(null);
            }
          }}
        >
          {replyTo ? (
            <p className="mb-1 flex items-center gap-2 text-xs text-ink-2">
              Replying to {replyTo.authorId === me ? "yourself" : replyTo.authorName}
              <button type="button" onClick={() => setReplyTo(null)} className="font-medium text-action hover:underline">
                Cancel
              </button>
            </p>
          ) : null}
          <label htmlFor="ws-composer" className="sr-only">
            Message
          </label>
          <textarea
            id="ws-composer"
            ref={composer}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.currentTarget.form as HTMLFormElement | null)?.requestSubmit();
            }}
            rows={2}
            maxLength={2000}
            placeholder={agent ? "e.g. Primary on main is confirmed; waiting on the guest bedroom location" : "Ask a question or share your thoughts"}
            className="w-full rounded-sm border border-line-strong bg-surface p-3 text-sm text-ink placeholder:text-muted"
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-xs text-muted">{draft.length}/2000</span>
            <Button type="submit" size="sm" disabled={act.busy || !draft.trim()}>
              Send
            </Button>
          </div>
        </form>
      </section>

      {/* Agent-only */}
      {agent ? (
        <section aria-label="Private to you" className="mt-4 rounded-lg border border-dashed border-line-strong bg-surface-2 p-4 md:p-5">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            <Lock size={15} aria-hidden /> Private assessment
          </h3>
          <p className="text-xs text-ink-2">Only the agent side sees this. It never appears in the shared conversation.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <RatingInput label="Private rating" value={assessment?.rating} onChange={(v) => act.run(() => backend.assess(h.propertyId, { rating: v ?? undefined, note: aNote }))} />
          </div>
          <label htmlFor="ws-assess" className="sr-only">
            Private note
          </label>
          <textarea id="ws-assess" value={aNote} onChange={(e) => setANote(e.target.value)} rows={2} maxLength={2000} placeholder="Pricing view, risks, talking points…" className="mt-2 w-full rounded-sm border border-line bg-surface p-2.5 text-sm" />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={act.busy} onClick={() => act.run(() => backend.assess(h.propertyId, { rating: assessment?.rating, note: aNote }))}>
              Save private note
            </Button>
            <Button size="sm" variant="ghost" disabled={act.busy} onClick={() => act.run(() => backend.archive(h.propertyId, !h.archivedAt))}>
              {h.archivedAt ? <ArchiveRestore size={16} aria-hidden /> : <Archive size={16} aria-hidden />}
              {h.archivedAt ? "Restore for everyone" : "Archive for everyone"}
            </Button>
          </div>
        </section>
      ) : null}
    </article>
  );
}
