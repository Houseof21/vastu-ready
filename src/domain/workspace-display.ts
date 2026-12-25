import type { Property } from "./property";
import type { SharedHome } from "./workspace";
import { askingPrice } from "./money";
import { formatUsd } from "@/lib/format";

/** County/listing adapters use zero for absent facts. Never display these as known. */
export function homeFacts(h: SharedHome, p?: Property): string {
  const known = (v: number | undefined) => v != null && Number.isFinite(v) && (v > 0 || p?.source === "mock" && v === 0) ? v : null;
  const beds = p ? known(p.beds) : h.external?.beds;
  const baths = p ? known(p.baths) : h.external?.baths;
  const sqft = p ? known(p.sqft) : h.external?.sqft;
  return [beds != null ? `${beds} bd` : null, baths != null ? `${baths} ba` : null, sqft != null ? `${sqft.toLocaleString("en-US")} sqft` : null].filter(Boolean).join(" · ") || "Facts not provided";
}

export function homePrice(h: SharedHome, p?: Property): string {
  const price = p ? askingPrice(p) : h.external?.price;
  return price != null && Number.isFinite(price) && price > 0 ? formatUsd(price) : "Price not provided";
}

