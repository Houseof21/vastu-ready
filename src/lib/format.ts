/** Formatting helpers (US defaults for the Raleigh MVP). */

export function formatUsd(amount: number, opts?: { compact?: boolean }): string {
  if (opts?.compact && Math.abs(amount) >= 1000) {
    // Deterministic compact form (Intl "compact" rounds differently in Node vs
    // browsers, which caused hydration mismatches like "$1.20M" vs "$1.2M").
    const sign = amount < 0 ? "-" : "";
    const a = Math.abs(amount);
    if (a >= 1_000_000) return `${sign}$${(Math.round(a / 10_000) / 100).toString()}M`;
    return `${sign}$${Math.round(a / 1000)}K`;
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatSqft(sqft: number): string {
  return `${new Intl.NumberFormat("en-US").format(sqft)} sq ft`;
}

export function formatAcres(acres: number): string {
  return `${acres.toFixed(acres < 1 ? 2 : 1)} ac`;
}

export function formatBaths(baths: number): string {
  return Number.isInteger(baths) ? `${baths}` : baths.toFixed(1);
}

export function formatDriveTime(minutes: number | null | undefined): string {
  if (minutes == null) return "—";
  return `${Math.round(minutes)} min`;
}

/**
 * A buyer's preferred tour time is free text, but older tour requests stored a
 * datetime-local value ("2026-12-24T10:00"). Show those as a readable date.
 */
export function formatPreferredTimes(text: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text.trim())) return text;
  const d = new Date(text.trim());
  if (Number.isNaN(d.getTime())) return text;
  return d.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
