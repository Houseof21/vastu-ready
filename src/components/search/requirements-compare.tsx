"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, XCircle, HelpCircle } from "lucide-react";
import { X } from "lucide-react";
import { MatchStatus, EmptyState } from "@/components/ui/status";
import { useUserState } from "@/components/providers/user-state";
import { useAllProperties } from "@/lib/use-scored";
import { useClientProfiles, useEvidenceFn } from "@/lib/use-evidence";
import { useNow } from "@/lib/use-matches";
import { criteriaOf, FIELD_BY_KEY, sanitizeCriteria, type SearchCriteria } from "@/domain/criteria";
import { evaluateMatch } from "@/domain/match";
import type { Evidence, FieldKey } from "@/domain/evidence";
import { formatUsd } from "@/lib/format";

const FACTS: FieldKey[] = ["price", "beds", "baths", "sqft", "lotAcres", "yearBuilt", "homeType", "garageSpaces", "hoaMonthly"];
const LAYOUT: FieldKey[] = ["primaryLevel", "bedroomsMain", "bedroomsUpper", "fullBathMain", "stepFreeEntry"];

function useDraft(): SearchCriteria | null {
  const [d, setD] = React.useState<SearchCriteria | null>(null);
  React.useEffect(() => {
    try {
      const raw = localStorage.getItem("vastu-ready:search-draft:v2");
      const c = raw ? sanitizeCriteria(JSON.parse(raw)) : null;
      if (c && c.rules.length) queueMicrotask(() => setD(c));
    } catch {
      /* none */
    }
  }, []);
  return d;
}
const STATE: Record<string, string> = { confirmed: "confirmed", reported: "reported", estimated: "estimate", conflicting: "disputed", unknown: "unknown" };

function show(e: Evidence<unknown>, field?: FieldKey): string {
  if (e.value == null) return "Unknown";
  const v =
    typeof e.value === "boolean"
      ? e.value ? "Yes" : "No"
      : (field === "price" || field === "hoaMonthly") && typeof e.value === "number"
        ? formatUsd(e.value)
        : typeof e.value === "number" && field === "sqft"
          ? e.value.toLocaleString("en-US")
          : (field && FIELD_BY_KEY[field]?.options?.find((o) => o.value === String(e.value))?.label) ?? String(e.value);
  return `${v}${e.state === "reported" || e.state === "confirmed" ? "" : ` (${STATE[e.state]})`}`;
}

/**
 * Side-by-side requirements for the compare tray (2–4 homes) against one profile.
 * Unknown is never shown as a pass; rows where homes differ are highlighted.
 */
export function RequirementsCompare() {
  const { compare, savedSearches, toggleCompare } = useUserState();
  const draft = useDraft();
  const all = useAllProperties();
  const clients = useClientProfiles();
  const evidenceFn = useEvidenceFn();
  const now = useNow();
  const options = React.useMemo(
    () => [
      ...(draft ? [{ id: "draft", label: "My Discover requirements", criteria: draft }] : []),
      ...clients.map((c) => ({ id: c.profileId, label: c.clientName, criteria: c.criteria })),
      ...savedSearches.filter((s) => !s.workspaceId).map((s) => ({ id: s.id, label: `My search: ${s.name}`, criteria: criteriaOf(s) })),
    ],
    [clients, savedSearches, draft],
  );
  const [sel, setSel] = React.useState("");
  const chosen = options.find((o) => o.id === sel) ?? options[0];
  const homes = compare.map((id) => all.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => !!p).slice(0, 4);
  if (homes.length < 2) {
    return (
      <EmptyState
        className="mb-8"
        title="Pick at least two homes"
        body={<>Use Compare on homes in <Link href="/feed" className="font-medium text-action underline">Discover</Link> or a shared workspace (up to four).</>}
      />
    );
  }

  const rows = homes.map((p) => ({ p, ev: evidenceFn(p), m: chosen ? evaluateMatch(chosen.criteria, evidenceFn(p), { now }) : null }));
  const hardRules = rows[0].m?.rules.filter((r) => r.hard) ?? [];
  const label = "sticky left-0 z-[1] bg-surface py-2.5 pl-4 pr-3 text-left font-normal";

  return (
    <section aria-label="Homes side by side" className="mb-8 rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-2 px-4 py-3">
        <h2 className="text-base font-semibold text-ink">Side by side</h2>
        {options.length ? (
          <label className="flex items-center gap-2 text-xs text-ink-2">
            Check against
            <select value={chosen?.id ?? ""} onChange={(e) => setSel(e.target.value)} className="h-10 rounded-sm border border-line-strong bg-surface px-2 text-sm text-ink">
              {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </label>
        ) : (
          <span className="text-xs text-muted">Set requirements in Discover to compare fit.</span>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className={`${label} w-44 text-xs font-medium text-ink-2`}>Home</th>
              {rows.map(({ p, m }) => (
                <th key={p.id} scope="col" className="min-w-44 px-3 py-2.5 text-left align-top font-medium text-ink">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/property/${encodeURIComponent(p.id)}`} className="hover:text-action">{p.address.line1}</Link>
                    <button type="button" onClick={() => toggleCompare(p.id)} aria-label={`Remove ${p.address.line1}`} className="-m-1 grid h-9 w-9 shrink-0 place-items-center rounded-sm text-ink-2 hover:bg-surface-2"><X size={15} aria-hidden /></button>
                  </div>
                  {m ? <div className="mt-1"><MatchStatus bucket={m.bucket} /></div> : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line-2">
            {hardRules.map((r) => {
              const cells = rows.map(({ m }) => m!.rules.find((x) => x.ruleId === r.ruleId)!);
              const differs = new Set(cells.map((c) => c.outcome)).size > 1;
              return (
                <tr key={r.ruleId} className={differs ? "bg-review-soft [&>th]:bg-review-soft" : ""}>
                  <th scope="row" className={`${label} text-ink`}>{r.label}<span className="block text-xs text-muted">Required</span></th>
                  {cells.map((c, i) => (
                    <td key={i} className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-1.5">
                        {c.outcome === "pass" ? <CheckCircle2 size={15} className="text-confirmed" aria-label="Meets" /> : c.outcome === "fail" ? <XCircle size={15} className="text-fail" aria-label="Does not meet" /> : <HelpCircle size={15} className="text-review" aria-label="Not verified" />}
                        {show(c.evidence, c.field)}
                      </span>
                    </td>
                  ))}
                </tr>
              );
            })}
            {[...FACTS, ...LAYOUT].filter((f) => !hardRules.some((r) => r.field === f)).map((f) => {
              const vals = rows.map(({ ev }) => show(ev[f] as Evidence<unknown>, f));
              const differs = new Set(vals).size > 1;
              return (
                <tr key={f} className={differs ? "bg-review-soft [&>th]:bg-review-soft" : ""}>
                  <th scope="row" className={`${label} text-ink-2`}>{FIELD_BY_KEY[f].label}</th>
                  {vals.map((v, i) => <td key={i} className={`px-3 py-2.5 ${v === "Unknown" ? "text-muted" : "text-ink"}`}>{v}</td>)}
                </tr>
              );
            })}
            {chosen ? (
              <tr>
                <th scope="row" className={`${label} text-ink-2`}>Still to verify</th>
                {rows.map(({ p, m }) => <td key={p.id} className="px-3 py-2.5 text-ink">{m!.unresolved.length || "—"}</td>)}
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line-2 px-4 py-2 text-xs text-muted">Highlighted rows differ between homes. Unknown and estimated details never count as meeting a requirement.</p>
    </section>
  );
}
