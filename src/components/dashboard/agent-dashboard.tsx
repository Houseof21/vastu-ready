"use client";

import * as React from "react";
import Link from "next/link";
import { Radar, Bell, CalendarClock, ListTodo, MessageCircle, BellOff, X } from "lucide-react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { ButtonLink } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { useActivity } from "@/lib/use-activity";
import { useClientProfiles, useEvidenceFn } from "@/lib/use-evidence";
import { useNow } from "@/lib/use-matches";
import { buildOpportunities, OPPORTUNITY_LABEL } from "@/domain/opportunity";
import { TOUR_STATUS_LABEL } from "@/domain/workspace";
import { VerificationQueue } from "@/components/verify/verification-queue";

const fmt = (ms: number) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(ms);

/**
 * Agent daily action center — built only from real state: activity events,
 * the shared matching engine, the verification queue, workspaces' tours/tasks and
 * client messages. Empty sections say so instead of showing filler.
 */
export function AgentDashboard() {
  const { hotSheetReview, workspaces, radar, updateRadar } = useUserState();
  const { data, error } = useActivity("demo");
  const profiles = useClientProfiles();
  const evidenceFn = useEvidenceFn();
  const now = useNow();
  const [showSnoozed, setShowSnoozed] = React.useState(false);

  const props = React.useMemo(() => new Map((data?.properties ?? []).map((p) => [p.id, p])), [data]);
  const radarResult = React.useMemo(() => {
    if (!data) return null;
    return buildOpportunities({
      records: data.records,
      events: data.events,
      evidenceFor: (id) => {
        const p = props.get(id);
        return p ? evidenceFn(p) : null;
      },
      profiles: profiles.map((p) => ({ profileId: p.profileId, clientName: p.clientName, criteria: p.criteria })),
      now,
      snapshot: radar.snapshot,
    });
  }, [data, props, evidenceFn, profiles, now, radar.snapshot]);

  // Persist the bucket snapshot so potential → confirmed transitions are detected later.
  const snapKey = radarResult ? JSON.stringify(radarResult.snapshot) : "";
  React.useEffect(() => {
    if (!radarResult) return;
    if (JSON.stringify(radar.snapshot) !== snapKey) updateRadar((r) => ({ ...r, snapshot: radarResult.snapshot }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapKey]);

  const opps = (radarResult?.opportunities ?? []).filter((o) => !radar.dismissed[o.id] && (showSnoozed || !(radar.snoozedUntil[o.id] > now)));
  const unreviewed = (data?.events ?? []).filter((e) => !hotSheetReview.reviewedEvents[e.id]);
  const sinceVisit = hotSheetReview.sessionBaseline == null ? unreviewed : unreviewed.filter((e) => e.at > hotSheetReview.sessionBaseline!);
  const tours = workspaces.flatMap((w) => w.tours.filter((t) => t.status !== "completed").map((t) => ({ ...t, client: w.clientName, wsId: w.id }))).sort((a, b) => a.proposedFor.localeCompare(b.proposedFor));
  const tasks = workspaces.flatMap((w) => w.tasks.filter((t) => !t.done).map((t) => ({ ...t, client: w.clientName, wsId: w.id })));
  // Clients awaiting follow-up: latest client comment is newer than any realtor comment on that home.
  const followUps = workspaces.flatMap((w) =>
    w.sharedHomes
      .map((h) => {
        const lastClient = Math.max(0, ...h.comments.filter((c) => c.by === "client").map((c) => c.at));
        const lastAgent = Math.max(0, ...h.comments.filter((c) => c.by === "realtor").map((c) => c.at));
        return lastClient > lastAgent ? { ws: w, propertyId: h.propertyId, at: lastClient, text: h.comments.filter((c) => c.by === "client").at(-1)?.text ?? "" } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x != null),
  );

  const stats = [
    { label: "New since last visit", value: sinceVisit.length, href: "/hot-sheet" },
    { label: "Opportunities", value: opps.length, href: "#radar" },
    { label: "Open tours", value: tours.length, href: "/tours" },
    { label: "Open tasks", value: tasks.length, href: "/tasks" },
    { label: "Awaiting your reply", value: followUps.length, href: "/clients" },
  ];

  return (
    <div>
      <Eyebrow>Agent workspace</Eyebrow>
      <h1 className="font-display text-3xl font-semibold text-ink">Today</h1>
      <p className="mt-1 text-sm text-ink-2">
        {data?.demo ? <><Badge tone="caution">Demo activity — fictional</Badge>{" "}</> : null}
        {data?.lastSuccessfulSyncAt ? `Listings as of ${fmt(data.lastSuccessfulSyncAt)} ET` : error ?? "Loading…"}
      </p>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="rounded-lg border border-line bg-surface px-4 py-3 hover:border-forest">
            <p className="font-display text-2xl font-semibold text-ink">{s.value}</p>
            <p className="text-xs text-ink-2">{s.label}</p>
          </Link>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <section id="radar" aria-labelledby="radar-h">
          <div className="flex items-center justify-between">
            <h2 id="radar-h" className="flex items-center gap-2 font-display text-xl font-semibold text-ink"><Radar size={18} /> Opportunity Radar</h2>
            <button className="text-xs text-ink-2 hover:text-forest" onClick={() => setShowSnoozed((v) => !v)}>{showSnoozed ? "Hide snoozed" : "Show snoozed"}</button>
          </div>
          <p className="mt-1 text-xs text-muted">From observed listing activity in the last 7 days, checked against each client&apos;s must-haves.</p>
          <div className="mt-3 space-y-2">
            {!profiles.length ? (
              <Card><CardBody className="text-sm text-ink-2">No client profiles yet — link a saved search to a client to see opportunities.</CardBody></Card>
            ) : !opps.length ? (
              <Card><CardBody className="text-sm text-ink-2">No new opportunities for your clients right now.</CardBody></Card>
            ) : (
              opps.map((o) => {
                const p = props.get(o.propertyId);
                return (
                  <Card key={o.id}>
                    <CardBody>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone={o.bucket === "confirmed" ? "good" : "caution"}>{OPPORTUNITY_LABEL[o.type]}</Badge>
                            <span className="text-xs text-muted">{o.atSource === "source" ? fmt(o.at) : `Observed ${fmt(o.at)}`} ET</span>
                          </div>
                          <p className="mt-1 font-medium text-ink">
                            <Link href={`/property/${encodeURIComponent(o.propertyId)}`} className="hover:text-forest">{p?.address.line1 ?? o.propertyId}</Link>
                            <span className="font-normal text-ink-2"> · {o.clientName}</span>
                          </p>
                          <p className="text-sm text-ink-2">{o.why}</p>
                          <p className="mt-1 text-xs font-medium text-forest">Next: {o.nextAction}</p>
                        </div>
                        <div className="flex gap-1">
                          <button aria-label="Snooze 3 days" title="Snooze 3 days" onClick={() => updateRadar((r) => ({ ...r, snoozedUntil: { ...r.snoozedUntil, [o.id]: Date.now() + 3 * 86_400_000 } }))} className="rounded-pill border border-line p-1.5 text-ink-2 hover:bg-surface-2"><BellOff size={13} /></button>
                          <button aria-label="Dismiss" title="Dismiss" onClick={() => updateRadar((r) => ({ ...r, dismissed: { ...r.dismissed, [o.id]: Date.now() } }))} className="rounded-pill border border-line p-1.5 text-ink-2 hover:bg-surface-2"><X size={13} /></button>
                        </div>
                      </div>
                    </CardBody>
                  </Card>
                );
              })
            )}
          </div>

          <h2 className="mt-8 flex items-center gap-2 font-display text-xl font-semibold text-ink"><Bell size={18} /> Priority verification</h2>
          <div className="mt-3"><VerificationQueue limit={4} compact /></div>
        </section>

        <aside className="space-y-6">
          <section aria-labelledby="fu-h">
            <h2 id="fu-h" className="flex items-center gap-2 font-display text-lg font-semibold text-ink"><MessageCircle size={16} /> Awaiting your reply</h2>
            {followUps.length ? (
              <ul className="mt-2 space-y-2">
                {followUps.map((f) => (
                  <li key={`${f.ws.id}-${f.propertyId}`}>
                    <Link href={`/workspace/${f.ws.id}`} className="block rounded-lg border border-line bg-surface px-3 py-2 text-sm hover:border-forest">
                      <span className="font-medium text-ink">{f.ws.clientName}</span>
                      <span className="block truncate text-xs text-ink-2">“{f.text}”</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">No unanswered client messages.</p>}
          </section>
          <section aria-labelledby="tour-h">
            <h2 id="tour-h" className="flex items-center gap-2 font-display text-lg font-semibold text-ink"><CalendarClock size={16} /> Tours</h2>
            {tours.length ? (
              <ul className="mt-2 space-y-2">
                {tours.slice(0, 6).map((t) => (
                  <li key={t.id} className="rounded-lg border border-line bg-surface px-3 py-2 text-sm">
                    <span className="font-medium text-ink">{t.client}</span>{" "}
                    <Badge tone={t.status === "confirmed" ? "good" : "neutral"}>{TOUR_STATUS_LABEL[t.status]}</Badge>
                    <span className="block text-xs text-ink-2">{t.proposedFor.replace("T", " ")} · {t.status === "proposed" ? "requested, not booked" : "confirmed by you"}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">No open tours.</p>}
          </section>
          <section aria-labelledby="task-h">
            <h2 id="task-h" className="flex items-center gap-2 font-display text-lg font-semibold text-ink"><ListTodo size={16} /> Tasks</h2>
            {tasks.length ? (
              <ul className="mt-2 space-y-1 text-sm">
                {tasks.slice(0, 8).map((t) => (
                  <li key={t.id}><Link href={`/workspace/${t.wsId}`} className="text-ink hover:text-forest">{t.title}</Link> <span className="text-xs text-muted">· {t.client}</span></li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">No open tasks.</p>}
            <ButtonLink size="sm" variant="ghost" className="mt-2" href="/tasks">All tasks</ButtonLink>
          </section>
        </aside>
      </div>
    </div>
  );
}
