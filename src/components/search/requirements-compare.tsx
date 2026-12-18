"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, XCircle, HelpCircle } from "lucide-react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { useUserState } from "@/components/providers/user-state";
import { useAllProperties } from "@/lib/use-scored";
import { useClientProfiles, useEvidenceFn } from "@/lib/use-evidence";
import { useNow } from "@/lib/use-matches";
import { criteriaOf, FIELD_BY_KEY } from "@/domain/criteria";
import { evaluateMatch } from "@/domain/match";
import type { Evidence, FieldKey } from "@/domain/evidence";
import { formatUsd } from "@/lib/format";

const LAYOUT: FieldKey[] = ["primaryLevel", "bedroomsMain", "bedroomsUpper", "fullBathMain", "stepFreeEntry"];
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
          : String(e.value);
  return `${v}${e.state === "reported" || e.state === "confirmed" ? "" : ` (${STATE[e.state]})`}`;
}

/**
 * Side-by-side requirements for the compare tray (2–4 homes) against one profile.
 * Unknown is never shown as a pass; rows where homes differ are highlighted.
 */
export function RequirementsCompare() {
  const { compare, savedSearches } = useUserState();
  const all = useAllProperties();
  const clients = useClientProfiles();
  const evidenceFn = useEvidenceFn();
  const now = useNow();
  const options = React.useMemo(
    () => [
      ...clients.map((c) => ({ id: c.profileId, label: c.clientName, criteria: c.criteria })),
      ...savedSearches.filter((s) => !s.workspaceId).map((s) => ({ id: s.id, label: `My search: ${s.name}`, criteria: criteriaOf(s) })),
    ],
    [clients, savedSearches],
  );
  const [sel, setSel] = React.useState("");
  const chosen = options.find((o) => o.id === sel) ?? options[0];
  const homes = compare.map((id) => all.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => !!p).slice(0, 4);
  if (homes.length < 2 || !chosen) return null;

  const rows = homes.map((p) => ({ p, ev: evidenceFn(p), m: evaluateMatch(chosen.criteria, evidenceFn(p), { now }) }));
  const hardRules = rows[0].m.rules.filter((r) => r.hard);

  return (
    <Card className="mb-8">
      <CardBody>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Eyebrow>Requirements side by side</Eyebrow>
          <label className="text-xs text-ink-2">For{" "}
            <select value={chosen.id} onChange={(e) => setSel(e.target.value)} className="rounded border border-line bg-surface px-2 py-1 text-sm">
              {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-line text-left">
                <th className="py-2 pr-3 font-medium text-ink-2">Requirement</th>
                {rows.map(({ p, m }) => (
                  <th key={p.id} className="py-2 pr-3 align-top font-medium text-ink">
                    <Link href={`/property/${encodeURIComponent(p.id)}`} className="hover:text-forest">{p.address.line1}</Link>
                    <div className="mt-1"><Badge tone={m.bucket === "confirmed" ? "good" : m.bucket === "potential" ? "caution" : "concern"}>{m.bucket === "confirmed" ? "Confirmed" : m.bucket === "potential" ? "Verify" : "Fails"}</Badge></div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {hardRules.map((r) => {
                const cells = rows.map(({ m }) => m.rules.find((x) => x.ruleId === r.ruleId)!);
                const differs = new Set(cells.map((c) => c.outcome)).size > 1;
                return (
                  <tr key={r.ruleId} className={`border-b border-line-2 ${differs ? "bg-gold-soft/40" : ""}`}>
                    <td className="py-2 pr-3 text-ink-2">{r.label}</td>
                    {cells.map((c, i) => (
                      <td key={i} className="py-2 pr-3">
                        <span className="inline-flex items-center gap-1">
                          {c.outcome === "pass" ? <CheckCircle2 size={14} className="text-good" aria-label="Meets" /> : c.outcome === "fail" ? <XCircle size={14} className="text-concern" aria-label="Fails" /> : <HelpCircle size={14} className="text-caution" aria-label="Unverified" />}
                          {show(c.evidence, c.field)}
                        </span>
                      </td>
                    ))}
                  </tr>
                );
              })}
              {LAYOUT.filter((f) => !hardRules.some((r) => r.field === f)).map((f) => {
                const vals = rows.map(({ ev }) => show(ev[f] as Evidence<unknown>));
                const differs = new Set(vals).size > 1;
                return (
                  <tr key={f} className={`border-b border-line-2 ${differs ? "bg-gold-soft/40" : ""}`}>
                    <td className="py-2 pr-3 text-muted">{FIELD_BY_KEY[f].label}</td>
                    {vals.map((v, i) => <td key={i} className="py-2 pr-3 text-ink-2">{v}</td>)}
                  </tr>
                );
              })}
              <tr>
                <td className="py-2 pr-3 text-muted">Still to verify</td>
                {rows.map(({ p, m }) => <td key={p.id} className="py-2 pr-3 text-ink-2">{m.unresolved.length || "—"}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">Highlighted rows differ between homes. “Unknown” and estimates are never counted as meeting a requirement.</p>
      </CardBody>
    </Card>
  );
}
