/**
 * Opt-in "new activity is waiting" email for shared workspaces (spec §5A: in-app
 * first; email only if the person opted in). Pure and tested. The email carries a
 * count and a link — never addresses, photos, prices or message text.
 */
export type DigestEvent = { clientId: string; actorId: string | null; propertyId: string | null; at: number };
export type DigestPref = { userId: string; clientId: string; email: boolean; muted: string[] };
export type DigestRead = { userId: string; clientId: string; scope: string; readAt: number };
export type DigestSent = { userId: string; clientId: string; lastEventAt: number };
export type Digest = { userId: string; clientId: string; count: number; newestAt: number };

/** Minimum gap since the newest event before emailing, so a burst becomes one email. */
export const DIGEST_QUIET_MS = 15 * 60_000;

export function buildDigests(
  events: DigestEvent[],
  prefs: DigestPref[],
  reads: DigestRead[],
  sent: DigestSent[],
  now: number,
): Digest[] {
  const out: Digest[] = [];
  for (const p of prefs) {
    if (!p.email) continue;
    const muted = new Set(p.muted);
    const cursor = (scope: string) => reads.find((r) => r.userId === p.userId && r.clientId === p.clientId && r.scope === scope)?.readAt ?? 0;
    const all = cursor("all");
    const lastSent = sent.find((s) => s.userId === p.userId && s.clientId === p.clientId)?.lastEventAt ?? 0;
    const pending = events.filter(
      (e) =>
        e.clientId === p.clientId &&
        e.actorId !== p.userId &&
        !(e.propertyId && muted.has(e.propertyId)) &&
        e.at > Math.max(all, e.propertyId ? cursor(e.propertyId) : 0, lastSent),
    );
    if (!pending.length) continue;
    const newestAt = Math.max(...pending.map((e) => e.at));
    if (now - newestAt < DIGEST_QUIET_MS) continue;
    out.push({ userId: p.userId, clientId: p.clientId, count: pending.length, newestAt });
  }
  return out;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function digestEmail(d: Digest, appUrl: string, brandName: string): { subject: string; html: string; text: string } {
  const url = `${appUrl.replace(/\/$/, "")}/workspace/${encodeURIComponent(d.clientId)}`;
  const n = `${d.count} new update${d.count === 1 ? "" : "s"}`;
  const subject = `${n} in your shared home search`;
  const text = `${n} in your shared workspace on ${brandName}.\n\nOpen it to see them: ${url}\n\nYou're getting this because you turned on email notices for this workspace. Turn them off from the workspace header.`;
  const html = `<p>${esc(n)} in your shared workspace on ${esc(brandName)}.</p><p><a href="${esc(url)}">Open your workspace</a></p><p style="color:#5c6b65;font-size:12px">You're getting this because you turned on email notices for this workspace. Turn them off from the workspace header.</p>`;
  return { subject, html, text };
}
