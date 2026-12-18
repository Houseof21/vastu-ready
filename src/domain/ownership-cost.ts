/**
 * Monthly ownership cost — transparent, deterministic, editable assumptions.
 * Each line says whether it's a PROVIDED figure (e.g. actual tax bill, HOA from the
 * listing) or an ESTIMATE from an assumption. Not a lender quote, approval, or
 * financial advice.
 */

export type Basis = "provided" | "estimate";
export type CostInputs = {
  price: number;
  downPayment: { kind: "percent" | "amount"; value: number };
  ratePct: number; // annual interest rate, %
  termYears: number;
  taxesAnnual: { value: number; basis: Basis } | null;
  /** Used when taxesAnnual is null: % of price per year (user-editable assumption). */
  taxRatePct: number;
  insuranceAnnual: { value: number; basis: Basis };
  hoaMonthly: { value: number; basis: Basis } | null;
  maintenancePctOfPrice: number; // per year
  utilitiesMonthly: number | null;
  /** PMI as % of loan per year when down < 20% (assumption). */
  pmiPct: number;
  closingCosts: { label: string; amount: number }[];
};

export type CostLine = { label: string; monthly: number; basis: Basis; note?: string };
export type CostResult = {
  loanAmount: number;
  downAmount: number;
  lines: CostLine[];
  totalMonthly: number;
  cashToClose: number;
  warnings: string[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Standard amortized principal & interest payment. */
export function monthlyPI(loan: number, ratePct: number, termYears: number): number {
  const n = Math.round(termYears * 12);
  if (loan <= 0 || n <= 0) return 0;
  const r = ratePct / 100 / 12;
  if (r === 0) return round2(loan / n);
  return round2((loan * r) / (1 - Math.pow(1 + r, -n)));
}

export function ownershipCost(i: CostInputs): CostResult {
  const warnings: string[] = [];
  const price = Math.max(0, i.price);
  const down = Math.min(price, Math.max(0, i.downPayment.kind === "percent" ? (price * i.downPayment.value) / 100 : i.downPayment.value));
  const loan = price - down;
  if (!(i.ratePct >= 0 && i.ratePct < 30)) warnings.push("Interest rate looks out of range.");
  if (!(i.termYears > 0 && i.termYears <= 40)) warnings.push("Loan term looks out of range.");

  const lines: CostLine[] = [{ label: "Principal & interest", monthly: monthlyPI(loan, i.ratePct, i.termYears), basis: "estimate", note: `${i.ratePct}% · ${i.termYears} yr · loan ${Math.round(loan).toLocaleString("en-US")}` }];
  if (i.taxesAnnual) lines.push({ label: "Property taxes", monthly: round2(i.taxesAnnual.value / 12), basis: i.taxesAnnual.basis });
  else lines.push({ label: "Property taxes", monthly: round2((price * i.taxRatePct) / 100 / 12), basis: "estimate", note: `${i.taxRatePct}% of price per year (assumption)` });
  lines.push({ label: "Homeowners insurance", monthly: round2(i.insuranceAnnual.value / 12), basis: i.insuranceAnnual.basis });
  if (i.hoaMonthly) lines.push({ label: "HOA dues", monthly: round2(i.hoaMonthly.value), basis: i.hoaMonthly.basis });
  else warnings.push("HOA dues unknown — not included.");
  if (price > 0 && down / price < 0.2 && i.pmiPct > 0)
    lines.push({ label: "Mortgage insurance (PMI)", monthly: round2((loan * i.pmiPct) / 100 / 12), basis: "estimate", note: "Down payment under 20% (assumption)" });
  lines.push({ label: "Maintenance reserve", monthly: round2((price * i.maintenancePctOfPrice) / 100 / 12), basis: "estimate", note: `${i.maintenancePctOfPrice}% of price per year` });
  if (i.utilitiesMonthly != null) lines.push({ label: "Utilities", monthly: round2(i.utilitiesMonthly), basis: "estimate" });

  const closing = i.closingCosts.reduce((s, c) => s + Math.max(0, c.amount), 0);
  return {
    loanAmount: round2(loan),
    downAmount: round2(down),
    lines,
    totalMonthly: round2(lines.reduce((s, l) => s + l.monthly, 0)),
    cashToClose: round2(down + closing),
    warnings,
  };
}

export const DEFAULT_COST_ASSUMPTIONS: Omit<CostInputs, "price" | "taxesAnnual" | "hoaMonthly"> = {
  downPayment: { kind: "percent", value: 20 },
  ratePct: 6.5,
  termYears: 30,
  taxRatePct: 0.9,
  insuranceAnnual: { value: 1800, basis: "estimate" },
  maintenancePctOfPrice: 1,
  utilitiesMonthly: null,
  pmiPct: 0.5,
  closingCosts: [],
};
