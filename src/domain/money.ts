/**
 * Money facts are different things and must never stand in for each other:
 * an ASKING price (what the seller wants) is not a county ASSESSED value (a tax
 * figure) is not an estimate. Unknown asking price stays unknown — it is never
 * filled from the assessed value, and budget checks never pass or fail on it.
 */
import type { Property } from "./property";

/** Live sources use 0 for "absent"; fictional demo homes are complete by construction. */
export function askingPrice(p: Pick<Property, "price" | "source">): number | null {
  return p.price > 0 ? p.price : null;
}

export function assessedValue(p: Pick<Property, "assessedValue">): number | null {
  return p.assessedValue != null && p.assessedValue > 0 ? p.assessedValue : null;
}

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** Header-style price text with the money type always named next to the number. */
export function priceDisplay(p: Pick<Property, "price" | "source" | "assessedValue">): { primary: string; secondary: string | null } {
  const ask = askingPrice(p);
  const assessed = assessedValue(p);
  if (ask != null) return { primary: usd(ask), secondary: assessed != null ? `County assessed value ${usd(assessed)}` : null };
  return {
    primary: "Asking price unknown",
    secondary: assessed != null ? `County assessed value ${usd(assessed)} (a tax figure, not a list price)` : null,
  };
}

/** Short form for cards and tables. */
export function priceShort(p: Pick<Property, "price" | "source" | "assessedValue">): string {
  const ask = askingPrice(p);
  return ask != null ? usd(ask) : "Price unknown";
}

/** A count that live sources leave at 0 when missing ("?" when unknown). Demo homes are complete. */
export function countShort(n: number, p: Pick<Property, "source">): string {
  return n > 0 || p.source === "mock" ? String(n) : "?";
}
