"use client";

import * as React from "react";
import { CheckCircle2, CircleHelp, Lightbulb, Wrench } from "lucide-react";
import type { Property } from "@/domain/property";
import { IDEA_STATUS_LABEL, renovationIdeas, totalUserCosts, type CostRange, type IdeaStatus } from "@/domain/renovation";
import { useEvidenceFn } from "@/lib/use-evidence";
import { formatUsd } from "@/lib/format";
import { cn } from "@/lib/cn";

const ICON: Record<IdeaStatus, { Icon: typeof CheckCircle2; cls: string }> = {
  present: { Icon: CheckCircle2, cls: "bg-confirmed-soft text-confirmed" },
  concept: { Icon: Lightbulb, cls: "bg-estimated-soft text-estimated" },
  needs_pro: { Icon: Wrench, cls: "bg-review-soft text-review" },
  unknown: { Icon: CircleHelp, cls: "bg-unknown-soft text-unknown" },
};

/** Property potential: ideas from this home's evidence, with the user's own cost ranges only. */
export function PotentialPanel({ property }: { property: Property }) {
  const evidenceFn = useEvidenceFn();
  const year = new Date().getFullYear();
  const ideas = React.useMemo(() => renovationIdeas(evidenceFn(property), year), [evidenceFn, property, year]);
  const [costs, setCosts] = React.useState<Record<string, CostRange | undefined>>({});
  const priced = ideas.filter((i) => i.status === "concept" || i.status === "needs_pro");
  const total = totalUserCosts(costs, priced.map((i) => i.id));

  const setCost = (id: string, k: "low" | "high", v: string) =>
    setCosts((c) => {
      const cur = c[id] ?? { low: NaN, high: NaN };
      const n = v.trim() === "" ? NaN : Number(v.replace(/[$,]/g, ""));
      return { ...c, [id]: { ...cur, [k]: n } };
    });

  return (
    <section id="potential" aria-labelledby="potential-h" className="mt-6 scroll-mt-32 rounded-lg border border-line bg-surface p-4 md:p-5">
      <h2 id="potential-h" className="text-lg font-semibold text-ink">Potential</h2>
      <p className="mt-1 text-sm text-ink-2">
        Ideas based on what&apos;s known about this home. None of this confirms a legal bedroom, structural feasibility, permits or resale value — have an architect or contractor assess anything you&apos;d act on.
      </p>
      <ul className="mt-4 space-y-3">
        {ideas.map((i) => {
          const s = ICON[i.status];
          const c = costs[i.id];
          return (
            <li key={i.id} className="rounded-sm border border-line-2 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-ink">{i.title}</p>
                <span className={cn("inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-xs font-semibold", s.cls)}>
                  <s.Icon size={13} aria-hidden /> {IDEA_STATUS_LABEL[i.status]}
                </span>
              </div>
              <p className="mt-1 text-sm text-ink-2">{i.why}</p>
              {i.ask ? <p className="mt-1 text-xs text-ink-2">Ask the listing agent: “{i.ask}”</p> : null}
              {i.status === "concept" || i.status === "needs_pro" ? (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-2">
                  <span>Your cost range (optional)</span>
                  <label className="sr-only" htmlFor={`lo-${i.id}`}>Low estimate for {i.title}</label>
                  <input id={`lo-${i.id}`} inputMode="numeric" placeholder="Low $" value={c && Number.isFinite(c.low) ? String(c.low) : ""} onChange={(e) => setCost(i.id, "low", e.target.value)} className="h-10 w-28 rounded-sm border border-line-strong bg-surface px-2 text-sm" />
                  <span aria-hidden>–</span>
                  <label className="sr-only" htmlFor={`hi-${i.id}`}>High estimate for {i.title}</label>
                  <input id={`hi-${i.id}`} inputMode="numeric" placeholder="High $" value={c && Number.isFinite(c.high) ? String(c.high) : ""} onChange={(e) => setCost(i.id, "high", e.target.value)} className="h-10 w-28 rounded-sm border border-line-strong bg-surface px-2 text-sm" />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {priced.length ? (
        <p className="mt-4 text-sm text-ink" aria-live="polite">
          {total.low || total.high ? <>Your entered ranges total {formatUsd(total.low)} – {formatUsd(total.high)}. </> : null}
          {total.unknown ? <span className="text-ink-2">{total.unknown} idea{total.unknown === 1 ? " has" : "s have"} no cost entered (unknown).</span> : null}
        </p>
      ) : null}
      <p className="mt-2 text-xs text-muted">We don&apos;t estimate costs for you; the numbers above are only what you type, kept on this page.</p>
    </section>
  );
}
