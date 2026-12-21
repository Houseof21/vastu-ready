import * as React from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, CircleHelp, Clock, Info, Inbox, XCircle } from "lucide-react";
import type { MatchBucket, MatchResult } from "@/domain/match";
import type { EvidenceState } from "@/domain/evidence";
import { cn } from "@/lib/cn";

/**
 * Shared status vocabulary (design spec §2). Match status and evidence status are
 * different things and use different labels. Every state carries an icon and text,
 * never colour alone, and a hard failure is never dressed up by a high score.
 */

const MATCH: Record<MatchBucket, { label: string; cls: string; Icon: typeof CheckCircle2 }> = {
  confirmed: { label: "Confirmed match", cls: "bg-confirmed-soft text-confirmed", Icon: CheckCircle2 },
  potential: { label: "Needs verification", cls: "bg-review-soft text-review", Icon: CircleHelp },
  fail: { label: "Not a match", cls: "bg-fail-soft text-fail", Icon: XCircle },
};

export function MatchStatus({ bucket, className, size = "sm" }: { bucket: MatchBucket; className?: string; size?: "sm" | "md" }) {
  const m = MATCH[bucket];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-pill font-semibold", size === "sm" ? "px-2.5 py-0.5 text-xs" : "px-3 py-1 text-sm", m.cls, className)}>
      <m.Icon size={size === "sm" ? 14 : 16} aria-hidden />
      {m.label}
    </span>
  );
}

/** Bucket plus the one or two requirements that decide it (unmet first, then unknown). */
export function MatchSummary({ match, max = 2, className }: { match: MatchResult; max?: number; className?: string }) {
  const notes = [
    ...match.failed.map((r) => ({ k: r.ruleId, t: `${r.label}: not met`, tone: "text-fail" })),
    ...match.unresolved.map((r) => ({ k: r.ruleId, t: `${r.label}: unknown`, tone: "text-review" })),
  ].slice(0, max);
  return (
    <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", className)}>
      <MatchStatus bucket={match.bucket} />
      {notes.map((n) => (
        <span key={n.k} className={cn("text-xs font-medium", n.tone)}>
          {n.t}
        </span>
      ))}
    </div>
  );
}

const EVIDENCE: Record<EvidenceState, { label: string; cls: string; Icon: typeof CheckCircle2 }> = {
  confirmed: { label: "Verified", cls: "bg-confirmed-soft text-confirmed", Icon: CheckCircle2 },
  reported: { label: "Reported", cls: "bg-estimated-soft text-estimated", Icon: Info },
  estimated: { label: "Estimated", cls: "bg-estimated-soft text-estimated", Icon: CircleDashed },
  conflicting: { label: "Conflicting", cls: "bg-review-soft text-review", Icon: AlertTriangle },
  unknown: { label: "Unknown", cls: "bg-unknown-soft text-unknown", Icon: CircleHelp },
};

/** Evidence state for one fact, e.g. <EvidenceIndicator state="estimated" subject="Facing" /> → "Facing estimated". */
export function EvidenceIndicator({ state, subject, className }: { state: EvidenceState; subject?: string; className?: string }) {
  const e = EVIDENCE[state];
  const label = subject ? `${subject} ${e.label.toLowerCase()}` : e.label;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-xs font-semibold", e.cls, className)}>
      <e.Icon size={13} aria-hidden />
      {label}
    </span>
  );
}

export function DataFreshnessLabel({ at, source, now, className }: { at: number | null; source: string; now: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs text-muted", className)}>
      <Clock size={13} aria-hidden />
      {source}
      {at ? <> · updated {relativeTime(at, now)}</> : " · update time unknown"}
    </span>
  );
}

export function relativeTime(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} day${d === 1 ? "" : "s"} ago`;
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
}

export function PageHeader({ title, description, actions, eyebrow, className }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; eyebrow?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3", className)}>
      <div className="min-w-0">
        {eyebrow ? <div className="mb-1 text-sm text-ink-2">{eyebrow}</div> : null}
        <h1 className="font-display text-[1.75rem] font-semibold leading-tight tracking-tight text-ink md:text-[2rem]">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-[0.95rem] text-ink-2">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({ title, body, action, icon, className }: { title: string; body?: React.ReactNode; action?: React.ReactNode; icon?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center rounded-lg border border-dashed border-line px-6 py-10 text-center", className)}>
      <span className="grid h-11 w-11 place-items-center rounded-pill bg-surface-2 text-ink-2" aria-hidden>
        {icon ?? <Inbox size={20} />}
      </span>
      <p className="mt-3 font-semibold text-ink">{title}</p>
      {body ? <div className="mt-1 max-w-md text-sm text-ink-2">{body}</div> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ title = "Something went wrong", body, onRetry }: { title?: string; body?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-fail-soft bg-fail-soft/50 px-4 py-3 text-sm">
      <p className="flex items-center gap-2 font-semibold text-fail">
        <AlertTriangle size={16} aria-hidden /> {title}
      </p>
      {body ? <p className="mt-1 text-ink-2">{body}</p> : null}
      {onRetry ? (
        <button type="button" onClick={onRetry} className="mt-2 min-h-9 rounded-sm border border-line-strong/60 bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-2">
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-sm bg-surface-2", className)} />;
}

export function Initials({ name, className, title }: { name: string; className?: string; title?: string }) {
  const init = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <span title={title ?? name} className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-pill border border-line bg-surface-2 text-[0.7rem] font-semibold text-ink-2", className)}>
      <span aria-hidden>{init || "?"}</span>
      <span className="sr-only">{name}</span>
    </span>
  );
}
