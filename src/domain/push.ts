/**
 * Who gets a push for new workspace activity (pure, tested). One push per recipient
 * per batch, never to the person who acted, never for muted homes or for events that
 * already produced a push. The payload is generic: no addresses, prices or messages.
 */
export type PushEvent = { id: string; actorId: string | null; propertyId: string | null };
export type PushPlan = { userId: string; count: number; eventIds: string[] }[];

export function planPushes(events: PushEvent[], actorId: string, recipients: string[], mutedByUser: Record<string, string[]>, alreadySent: Set<string>): PushPlan {
  const fresh = events.filter((e) => e.actorId === actorId && !alreadySent.has(e.id));
  const out: PushPlan = [];
  for (const u of new Set(recipients)) {
    if (u === actorId) continue;
    const muted = new Set(mutedByUser[u] ?? []);
    const mine = fresh.filter((e) => !(e.propertyId && muted.has(e.propertyId)));
    if (mine.length) out.push({ userId: u, count: mine.length, eventIds: mine.map((e) => e.id) });
  }
  return out;
}

export function pushPayload(clientId: string, count: number) {
  return {
    title: "New activity in your home search",
    body: `${count} new update${count === 1 ? "" : "s"} — open to see.`,
    url: `/workspace/${encodeURIComponent(clientId)}`,
    tag: `ws-${clientId}`,
  };
}
