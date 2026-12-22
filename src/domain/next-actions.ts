/**
 * Agent "Next up": the few most urgent things to do, built only from real items
 * already on the dashboard (no invented counts). Pure and deterministic (tested).
 *
 * Order: buyers waiting on a reply (longest wait first) → tour requests to confirm
 * (oldest first) → confirmed new matches to share → open tasks (oldest first) →
 * one summary item for the verification queue.
 */

export type NextAction = {
  id: string;
  kind: "reply" | "tour" | "share" | "task" | "verify";
  title: string;
  /** Why this is next, in plain words. */
  reason: string;
  client: string | null;
  href: string;
  at: number | null;
};

export type NextActionInput = {
  replies: { wsId: string; client: string; propertyId: string; at: number; text: string }[];
  tourRequests: { wsId: string; client: string; propertyId: string; at: number; preferred: string | null }[];
  confirmedMatches: { propertyId: string; client: string; address: string; at: number }[];
  tasks: { id: string; wsId: string; client: string; title: string; at: number }[];
  verifyCount: number;
};

const home = (wsId: string, propertyId: string) => `/workspace/${encodeURIComponent(wsId)}?home=${encodeURIComponent(propertyId)}`;

export function nextActions(i: NextActionInput, limit = 4): NextAction[] {
  const out: NextAction[] = [];
  for (const r of [...i.replies].sort((a, b) => a.at - b.at)) {
    out.push({
      id: `reply:${r.wsId}:${r.propertyId}`,
      kind: "reply",
      title: `Reply to ${r.client}`,
      reason: r.text ? `“${r.text.length > 90 ? `${r.text.slice(0, 87)}…` : r.text}”` : "New message about a home",
      client: r.client,
      href: home(r.wsId, r.propertyId),
      at: r.at,
    });
  }
  for (const t of [...i.tourRequests].sort((a, b) => a.at - b.at)) {
    out.push({
      id: `tour:${t.wsId}:${t.propertyId}`,
      kind: "tour",
      title: `Confirm a tour time for ${t.client}`,
      reason: t.preferred ? `Requested, not booked yet. Prefers ${t.preferred}.` : "Requested, not booked yet.",
      client: t.client,
      href: home(t.wsId, t.propertyId),
      at: t.at,
    });
  }
  for (const m of [...i.confirmedMatches].sort((a, b) => b.at - a.at)) {
    out.push({
      id: `share:${m.client}:${m.propertyId}`,
      kind: "share",
      title: `Share ${m.address} with ${m.client}`,
      reason: "New listing that meets every must-have on record.",
      client: m.client,
      href: `/property/${encodeURIComponent(m.propertyId)}`,
      at: m.at,
    });
  }
  for (const t of [...i.tasks].sort((a, b) => a.at - b.at)) {
    out.push({ id: `task:${t.wsId}:${t.id}`, kind: "task", title: t.title, reason: "Open task", client: t.client, href: `/workspace/${encodeURIComponent(t.wsId)}`, at: t.at });
  }
  const top = out.slice(0, limit);
  if (i.verifyCount > 0 && top.length < limit) {
    top.push({
      id: "verify",
      kind: "verify",
      title: `Check ${i.verifyCount} unconfirmed detail${i.verifyCount === 1 ? "" : "s"}`,
      reason: "Homes that could fit a client once a detail is confirmed.",
      client: null,
      href: "/verify",
      at: null,
    });
  }
  return top;
}
