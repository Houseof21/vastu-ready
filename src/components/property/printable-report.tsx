"use client";

import { priceDisplay } from "@/domain/money";
import * as React from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUserState, useHydrated } from "@/components/providers/user-state";
import { useAllProperties } from "@/lib/use-scored";
import { useClientProfiles, useEvidenceFn } from "@/lib/use-evidence";
import { useNow } from "@/lib/use-matches";
import { criteriaOf } from "@/domain/criteria";
import { preTourChecklist } from "@/domain/pretour";

const MARK = { pass: "✓ Meets", fail: "✗ Doesn't meet", confirm: "? Needs confirmation" } as const;

/**
 * Branded, print-ready property report for a client profile. Only fields we
 * display elsewhere; demo homes are labeled fictional on every page; estimates and
 * unknowns are labeled; no appraisal or guarantee language.
 */
export function PrintableReport({ id }: { id: string }) {
  const hydrated = useHydrated();
  const { realtorProfile, savedSearches } = useUserState();
  const props = useAllProperties();
  const clients = useClientProfiles();
  const evidenceFn = useEvidenceFn();
  const now = useNow();
  const p = props.find((x) => x.id === id);
  const options = [
    ...clients.map((c) => ({ id: c.profileId, label: c.clientName, criteria: c.criteria })),
    ...savedSearches.filter((s) => !s.workspaceId).map((s) => ({ id: s.id, label: s.name, criteria: criteriaOf(s) })),
  ];
  const [sel, setSel] = React.useState("");
  const chosen = options.find((o) => o.id === sel) ?? options[0];

  if (!p) return <p className="text-muted">{hydrated ? "Home not found." : "Loading…"}</p>;
  const t = chosen ? preTourChecklist(chosen.criteria, evidenceFn(p), { now }) : null;

  return (
    <article className="mx-auto max-w-3xl bg-surface p-8 print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 print:hidden">
        {options.length ? (
          <label className="text-sm text-ink-2">For{" "}
            <select value={chosen?.id} onChange={(e) => setSel(e.target.value)} className="rounded border border-line bg-surface px-2 py-1 text-sm">
              {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </label>
        ) : <span className="text-sm text-muted">Add a saved search or client to include a requirements checklist.</span>}
        <Button size="sm" onClick={() => window.print()}><Printer size={14} /> Print / Save as PDF</Button>
      </div>

      {p.isDemo ? <p className="mb-4 border border-line px-3 py-2 text-xs font-semibold uppercase tracking-wide text-ink">Fictional demo home — not a real listing</p> : null}
      <header className="border-b border-line pb-4">
        <p className="text-xs uppercase tracking-wider text-forest">{realtorProfile?.brokerage || "Prepared with Revasa"}</p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-ink">{p.address.line1}</h1>
        <p className="text-ink-2">{p.address.city}, {p.address.state} {p.address.zip}</p>
        <p className="mt-2 text-sm text-ink-2">
          {priceDisplay(p).primary}{priceDisplay(p).secondary ? ` (${priceDisplay(p).secondary})` : ""} · {p.beds || "?"} bd · {p.baths || "?"} ba{p.sqft ? ` · ${p.sqft.toLocaleString("en-US")} sq ft` : ""}
        </p>
        <p className="mt-2 text-xs text-muted">
          Prepared {new Date(now).toLocaleDateString()} {realtorProfile?.name ? `by ${realtorProfile.name}` : ""}{chosen ? ` for ${chosen.label}` : ""}
        </p>
      </header>

      {t ? (
        <section className="mt-5">
          <h2 className="font-display text-xl font-semibold text-ink">Requirements</h2>
          <p className="mt-1 text-sm text-ink">{t.verdict}</p>
          <table className="mt-3 w-full text-sm">
            <tbody>
              {t.mustHaves.map((m, i) => (
                <tr key={i} className="border-b border-line-2">
                  <td className="py-1.5 pr-3 font-medium text-ink">{MARK[m.status]}</td>
                  <td className="py-1.5 pr-3 text-ink-2">{m.detail}</td>
                  <td className="py-1.5 text-xs text-muted">{m.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {t.questions.length ? (
            <>
              <h3 className="mt-4 text-sm font-semibold text-ink">Open questions</h3>
              <ol className="mt-1 list-decimal pl-5 text-sm text-ink-2">{t.questions.map((q) => <li key={q.field}>{q.question}</li>)}</ol>
            </>
          ) : null}
        </section>
      ) : null}

      <footer className="mt-8 border-t border-line pt-3 text-[11px] leading-snug text-muted">
        Listing facts come from the source shown for each item and may be incomplete; “needs confirmation” items are not
        verified. Estimates (such as GIS facing) are not measurements. This report is not an appraisal, inspection, or legal
        or financial advice. Vastu observations are traditional preferences, not guarantees. MLS data display is subject to
        the listing source&apos;s terms.
      </footer>
    </article>
  );
}
