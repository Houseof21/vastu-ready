import type { SavedSearch } from "./search";
import type { AutoMatch } from "./auto-match";
import { FACING_FIT_LABEL } from "./auto-match";

/**
 * Saved-search alerts — pure decisions (unit-tested). The job in
 * lib/alerts-server.ts does the I/O.
 *
 *  - "daily" searches are due once ~a day (20h guard absorbs schedule drift).
 *  - "instant" searches are due on every run of the job (as often as it's scheduled).
 *  - A home is only ever emailed once per search (idempotent via delivery log).
 */

const DAILY_MS = 20 * 60 * 60 * 1000;

export function isDue(search: SavedSearch, lastSentAt: number | null, now: number): boolean {
  if (search.notify === "off") return false;
  if (search.notify === "instant") return true;
  return lastSentAt == null || now - lastSentAt >= DAILY_MS;
}

export function newMatches(matches: AutoMatch[], alreadySent: Set<string>, max = 10): AutoMatch[] {
  return matches.filter((m) => !alreadySent.has(m.property.id)).slice(0, max);
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const usd = (n: number) => (n > 0 ? `$${Math.round(n).toLocaleString("en-US")}` : "Price n/a");

export function alertEmail(input: { searchName: string; searchId: string; matches: AutoMatch[]; appUrl: string }): {
  subject: string;
  html: string;
  text: string;
} {
  const base = input.appUrl.replace(/\/$/, "");
  const name = input.searchName || "your saved search";
  const n = input.matches.length;
  const subject = `${n} new ${n === 1 ? "home matches" : "homes match"} “${name}”`;
  const lines = input.matches.map((m) => {
    const p = m.property;
    return {
      url: `${base}/property/${encodeURIComponent(p.id)}`,
      title: `${p.address.line1}, ${p.address.city}`,
      facts: `${usd(p.price)} · ${p.beds} bd · ${p.baths} ba${p.sqft ? ` · ${p.sqft.toLocaleString("en-US")} sqft` : ""}`,
      fit: m.facingFit === "any" ? "Confirmed match" : `Confirmed match · ${FACING_FIT_LABEL[m.facingFit]}`,
    };
  });
  const text =
    `New homes for ${name}:\n\n` +
    lines.map((l) => `${l.title}\n${l.facts}\n${l.fit}\n${l.url}`).join("\n\n") +
    `\n\nFacing marked "to confirm" hasn't been verified yet.\nManage alerts: ${base}/searches/${encodeURIComponent(input.searchId)}`;
  const html =
    `<div style="font-family:system-ui,sans-serif;max-width:560px;color:#1d2a22">` +
    `<h2 style="margin:0 0 12px">New homes for ${esc(name)}</h2>` +
    lines
      .map(
        (l) =>
          `<div style="padding:12px 0;border-top:1px solid #e5e2da"><a href="${esc(l.url)}" style="font-weight:600;color:#24533a">${esc(l.title)}</a>` +
          `<div style="font-size:14px">${esc(l.facts)}</div><div style="font-size:13px;color:#5b6660">${esc(l.fit)}</div></div>`,
      )
      .join("") +
    `<p style="font-size:12px;color:#5b6660;margin-top:16px">Facing marked “to confirm” hasn’t been verified yet. ` +
    `<a href="${esc(`${base}/searches/${encodeURIComponent(input.searchId)}`)}">Manage this alert</a></p></div>`;
  return { subject, html, text };
}

// ---- Change alerts (Opportunity Radar → email) ---------------------------------

import type { Opportunity } from "./opportunity";
import { OPPORTUNITY_LABEL } from "./opportunity";

export function radarEmail(input: { searchName: string; searchId: string; items: { o: Opportunity; address: string }[]; appUrl: string }) {
  const base = input.appUrl.replace(/\/$/, "");
  const name = input.searchName || "your saved search";
  const subject = `${input.items.length} update${input.items.length === 1 ? "" : "s"} for “${name}”`;
  const rows = input.items.map(({ o, address }) => ({
    title: `${OPPORTUNITY_LABEL[o.type]}: ${address}`,
    why: o.why,
    status: o.bucket === "confirmed" ? "Meets every must-have" : "Needs verification before touring",
    url: `${base}/property/${encodeURIComponent(o.propertyId)}`,
  }));
  const text =
    `Updates for ${name}:\n\n` +
    rows.map((r) => `${r.title}\n${r.why}\n${r.status}\n${r.url}`).join("\n\n") +
    `\n\nManage alerts: ${base}/searches/${encodeURIComponent(input.searchId)}`;
  const html =
    `<div style="font-family:system-ui,sans-serif;max-width:560px;color:#1d2a22"><h2 style="margin:0 0 12px">Updates for ${esc(name)}</h2>` +
    rows.map((r) => `<div style="padding:12px 0;border-top:1px solid #e5e2da"><a href="${esc(r.url)}" style="font-weight:600;color:#24533a">${esc(r.title)}</a><div style="font-size:14px">${esc(r.why)}</div><div style="font-size:13px;color:#5b6660">${esc(r.status)}</div></div>`).join("") +
    `<p style="font-size:12px;color:#5b6660;margin-top:16px"><a href="${esc(`${base}/searches/${encodeURIComponent(input.searchId)}`)}">Manage these alerts</a></p></div>`;
  return { subject, html, text };
}
