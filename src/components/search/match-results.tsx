"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, HelpCircle, XCircle } from "lucide-react";
import { Card, CardBody, Badge } from "@/components/ui/primitives";
import { PropertyImage } from "@/components/vastu/property-image";
import { formatUsd } from "@/lib/format";
import type { Matched, bucketize } from "@/lib/use-matches";
import type { RuleResult } from "@/domain/match";

type Buckets = ReturnType<typeof bucketize>;
type Tab = "confirmed" | "potential" | "nearMiss";

const TAB_LABEL: Record<Tab, string> = {
  confirmed: "Confirmed matches",
  potential: "Needs verification",
  nearMiss: "Near misses",
};

/**
 * Results in evidence buckets. Confirmed and potential are never mixed; near
 * misses are shown separately with the exact failing rule — hard requirements
 * are never relaxed automatically.
 */
export function MatchResults({ buckets, emptyHint }: { buckets: Buckets; emptyHint?: React.ReactNode }) {
  const [tab, setTab] = React.useState<Tab>("confirmed");
  const list = buckets[tab];
  return (
    <div>
      <div role="tablist" aria-label="Match results" className="flex flex-wrap gap-1 border-b border-line">
        {(Object.keys(TAB_LABEL) as Tab[]).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === t ? "border-forest text-forest" : "border-transparent text-ink-2 hover:text-ink"}`}
          >
            {TAB_LABEL[t]} <span className="text-muted">({buckets[t].length})</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">
        {tab === "confirmed"
          ? "Every required item is backed by listing data or a confirmation."
          : tab === "potential"
            ? "Nothing fails, but at least one required item is unknown, estimated or disputed. Verify before touring."
            : "Misses exactly one requirement. Shown for context only — your requirements aren't changed."}
      </p>
      <div className="mt-3 space-y-3">
        {list.length ? (
          list.map((m) => <MatchRow key={m.id} m={m} />)
        ) : (
          <Card>
            <CardBody className="text-sm text-ink-2">
              {tab === "confirmed" && buckets.potential.length
                ? `No confirmed matches yet — ${buckets.potential.length} home(s) could qualify once details are verified.`
                : tab === "confirmed" && buckets.nearMiss.length
                  ? `No matches. ${buckets.nearMiss.length} home(s) miss by one requirement — see Near misses.`
                  : (emptyHint ?? "No homes in this group.")}
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}

const ICON = {
  pass: <CheckCircle2 size={13} className="text-good" aria-hidden />,
  fail: <XCircle size={13} className="text-concern" aria-hidden />,
  other: <HelpCircle size={13} className="text-caution" aria-hidden />,
};

function RuleChip({ r }: { r: RuleResult }) {
  const icon = r.outcome === "pass" ? ICON.pass : r.outcome === "fail" ? ICON.fail : ICON.other;
  const word = r.outcome === "pass" ? "Meets" : r.outcome === "fail" ? "Fails" : "Unverified";
  return (
    <li className="flex items-start gap-1.5 text-xs text-ink-2">
      {icon}
      <span><span className="sr-only">{word}: </span>{r.reason}</span>
    </li>
  );
}

function MatchRow({ m }: { m: Matched }) {
  const p = m.property;
  const tone = m.match.bucket === "confirmed" ? "good" : m.match.bucket === "potential" ? "caution" : "concern";
  const show = m.match.bucket === "confirmed"
    ? m.match.rules.filter((r) => r.hard).slice(0, 4)
    : [...m.match.failed, ...m.match.unresolved].slice(0, 5);
  return (
    <Card>
      <div className="grid gap-0 sm:grid-cols-[180px_minmax(0,1fr)]">
        <div className="h-36 sm:h-full">
          <PropertyImage imageKey={p.heroImage || p.id} url={p.heroImage?.startsWith("http") ? p.heroImage : null} alt={p.address.line1} rounded="rounded-t-lg sm:rounded-l-lg sm:rounded-tr-none" />
        </div>
        <CardBody>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <Link href={`/property/${encodeURIComponent(p.id)}`} className="font-display text-lg font-semibold text-ink hover:text-forest">
                {p.address.line1}
              </Link>
              <p className="text-sm text-ink-2">
                {p.address.city} · {p.price ? formatUsd(p.price) : "Price unknown"} · {p.beds || "?"} bd · {p.baths || "?"} ba
                {p.isDemo ? " · Fictional demo home" : ""}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <Badge tone={tone}>{m.match.bucket === "confirmed" ? "Confirmed" : m.match.bucket === "potential" ? "Needs verification" : "Near miss"}</Badge>
              {m.match.preferenceScore != null ? <span className="text-xs text-ink-2">Preferences {m.match.preferenceScore}%</span> : null}
              <span className="text-xs text-muted">
                {m.match.completeness.known}/{m.match.completeness.total} requirements verified
              </span>
            </div>
          </div>
          {show.length ? <ul className="mt-2 space-y-1">{show.map((r) => <RuleChip key={r.ruleId} r={r} />)}</ul> : null}
        </CardBody>
      </div>
    </Card>
  );
}
