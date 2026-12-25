"use client";

import * as React from "react";
import { Calculator } from "lucide-react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { DEFAULT_COST_ASSUMPTIONS, ownershipCost, type CostInputs } from "@/domain/ownership-cost";
import { formatUsd } from "@/lib/format";
import type { Property } from "@/domain/property";
import { useEvidenceFn } from "@/lib/use-evidence";
import { askingPrice } from "@/domain/money";

/** Editable, itemized monthly cost estimate. Provided figures are labeled as such. */
export function OwnershipCostPanel({ property }: { property: Property }) {
  const evidenceFn = useEvidenceFn();
  const hoa = evidenceFn(property).hoaMonthly;
  const [i, setI] = React.useState<CostInputs>(() => ({
    ...DEFAULT_COST_ASSUMPTIONS,
    // Asking price only. The county assessed value is never used as a price.
    price: askingPrice(property) ?? 0,
    taxesAnnual: null,
    hoaMonthly: hoa.value != null && (hoa.state === "reported" || hoa.state === "confirmed") ? { value: Number(hoa.value), basis: "provided" } : null,
  }));
  const r = ownershipCost(i);
  const num = (v: string, d: number) => (v === "" || !Number.isFinite(Number(v)) ? d : Number(v));
  const field = (label: string, value: number, onChange: (n: number) => void, step = "any") => (
    <label className="text-xs text-ink-2">
      {label}
      <input type="number" step={step} value={value} onChange={(e) => onChange(num(e.target.value, value))} className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm" />
    </label>
  );
  return (
    <Card className="mt-6">
      <CardBody>
        <Eyebrow className="flex items-center gap-1.5"><Calculator size={13} /> Monthly cost estimate</Eyebrow>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {field(askingPrice(property) != null ? "Price ($, asking)" : "Scenario price ($)", i.price, (n) => setI({ ...i, price: n }))}
          {field("Down payment (%)", i.downPayment.value, (n) => setI({ ...i, downPayment: { kind: "percent", value: n } }))}
          {field("Rate (%)", i.ratePct, (n) => setI({ ...i, ratePct: n }))}
          {field("Term (years)", i.termYears, (n) => setI({ ...i, termYears: n }), "1")}
          {field("Annual taxes ($, blank = estimate)", i.taxesAnnual?.value ?? 0, (n) => setI({ ...i, taxesAnnual: n > 0 ? { value: n, basis: "provided" } : null }))}
          {field("Insurance ($/yr)", i.insuranceAnnual.value, (n) => setI({ ...i, insuranceAnnual: { value: n, basis: "estimate" } }))}
          {field("HOA ($/mo)", i.hoaMonthly?.value ?? 0, (n) => setI({ ...i, hoaMonthly: n > 0 ? { value: n, basis: i.hoaMonthly?.basis ?? "estimate" } : null }))}
          {field("Maintenance (% of price/yr)", i.maintenancePctOfPrice, (n) => setI({ ...i, maintenancePctOfPrice: n }))}
        </div>
        {i.price <= 0 ? (
          <p className="mt-4 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink-2" data-cost-needs-price>
            The asking price isn&apos;t known. Enter a price you want to test to see a monthly scenario.
          </p>
        ) : (
        <>
        <table className="mt-4 w-full text-sm">
          <tbody>
            {r.lines.map((l) => (
              <tr key={l.label} className="border-b border-line-2">
                <td className="py-1.5 text-ink">{l.label}{l.note ? <span className="block text-xs text-muted">{l.note}</span> : null}</td>
                <td className="py-1.5"><Badge tone={l.basis === "provided" ? "good" : "neutral"}>{l.basis === "provided" ? "Provided" : "Estimate"}</Badge></td>
                <td className="py-1.5 text-right font-medium text-ink">{formatUsd(Math.round(l.monthly))}</td>
              </tr>
            ))}
            <tr>
              <td className="pt-2 font-semibold text-ink" colSpan={2}>Estimated monthly total</td>
              <td className="pt-2 text-right font-display text-xl font-semibold text-ink">{formatUsd(Math.round(r.totalMonthly))}</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-2 text-xs text-ink-2">Down payment {formatUsd(Math.round(r.downAmount))} · loan {formatUsd(Math.round(r.loanAmount))}. Closing costs not included unless added.</p>
        {r.warnings.length ? <ul className="mt-1 text-xs text-caution">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul> : null}
        </>
        )}
        <p className="mt-2 text-xs text-muted">An estimate from the assumptions above — not a lender quote, approval, or financial advice. Ask a lender for actual terms.</p>
      </CardBody>
    </Card>
  );
}
