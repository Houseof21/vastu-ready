"use client";

import { formatPreferredTimes } from "@/lib/format";
import * as React from "react";
import Link from "next/link";
import { Radar, Bell, CalendarClock, ListTodo, MessageCircle, BellOff, X } from "lucide-react";
import { Card, CardBody, Badge } from "@/components/ui/primitives";
import { ButtonLink } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { useActivity } from "@/lib/use-activity";
import { useClientProfiles, useEvidenceFn } from "@/lib/use-evidence";
import { useNow } from "@/lib/use-matches";
import { buildOpportunities, OPPORTUNITY_LABEL } from "@/domain/opportunity";
import { VerificationQueue } from "@/components/verify/verification-queue";
import { buildVerificationQueue } from "@/domain/verification";
import { useAllProperties } from "@/lib/use-scored";
import { AGENT_ID, TOUR_STATUS_V2_LABEL, normalizeWorkspace, openTour, unreadCounts } from "@/domain/shared-workspace";
import { formatWhen } from "@/components/workspace/home-card";
import { PageHeader } from "@/components/ui/status";
import { TrialGuide } from "@/components/trial/trial-guide";
import { nextActions } from "@/domain/next-actions";
import { ArrowRight } from "lucide-react";

const fmt = (ms: number) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(ms);

/**
 * Agent daily action center — built only from real state: activity events,
 * the shared matching engine, the verification queue, workspaces' tours/tasks and
 * client messages. Empty sections say so instead of showing filler.
 */
export function AgentDashboard() {
  const { hotSheetReview, workspaces: rawWorkspaces, radar, updateRadar, realtorProfile, verifications } = useUserState();
  const workspaces = React.useMemo(() => rawWorkspaces.map(normalizeWorkspace), [rawWorkspaces]);
  const allProps = useAllProperties();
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
  // Open tours: requests first (they need action), then scheduled by time. Requests are never shown as booked.
  const tours = workspaces
    .flatMap((w) => w.sharedHomes.map((h) => ({ t: openTour(w, h.propertyId), w, h })).filter((x) => x.t).map(({ t, w }) => ({ ...t!, client: w.clientName, wsId: w.id })))
    .sort((a, b) => (a.v2Status === "scheduled" ? 1 : 0) - (b.v2Status === "scheduled" ? 1 : 0) || (a.scheduledFor ?? "").localeCompare(b.scheduledFor ?? "") || a.at - b.at);
  const tasks = workspaces.flatMap((w) => w.tasks.filter((t) => !t.done).map((t) => ({ ...t, client: w.clientName, wsId: w.id })));
  // Clients awaiting follow-up: latest client comment is newer than any realtor comment on that home.
  const followUps = workspaces.flatMap((w) =>
    w.sharedHomes
      .map((h) => {
        const live = (h.thread ?? []).filter((c) => !c.deletedAt);
        const buyer = live.filter((c) => c.authorId !== AGENT_ID);
        const lastClient = Math.max(0, ...buyer.map((c) => c.at));
        const lastAgent = Math.max(0, ...live.filter((c) => c.authorId === AGENT_ID).map((c) => c.at));
        return lastClient > lastAgent ? { ws: w, propertyId: h.propertyId, at: lastClient, text: buyer.at(-1)?.text ?? "" } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x != null),
  );
  const verifyCount = React.useMemo(
    () => buildVerificationQueue(allProps, profiles.map((p) => ({ profileId: p.profileId, clientName: p.clientName, criteria: p.criteria })), verifications, { now }).length,
    [allProps, profiles, verifications, now],
  );
  const confirmedMatches = opps.filter((o) => o.bucket === "confirmed").length;
  const unreadUpdates = workspaces.reduce((n, w) => n + unreadCounts(w, AGENT_ID).total, 0);

  const next = nextActions({
    replies: followUps.map((f) => ({ wsId: f.ws.id, client: f.ws.clientName, propertyId: f.propertyId, at: f.at, text: f.text })),
    tourRequests: tours
      .filter((t) => t.v2Status === "requested")
      .map((t) => ({ wsId: t.wsId, client: t.client, propertyId: t.propertyId, at: t.at, preferred: t.preferredTimes ? formatPreferredTimes(t.preferredTimes) : null })),
    confirmedMatches: opps
      .filter((o) => o.bucket === "confirmed")
      .map((o) => ({ propertyId: o.propertyId, client: o.clientName, address: props.get(o.propertyId)?.address.line1 ?? "a new listing", at: o.at })),
    tasks: tasks.map((t) => ({ id: t.id, wsId: t.wsId, client: t.client, title: t.title, at: t.at })),
    verifyCount,
  });

  const stats = [
    { label: "Unreviewed listings", value: unreviewed.length, hint: sinceVisit.length ? `${sinceVisit.length} new since last visit` : null, href: "/hot-sheet" },
    { label: "Confirmed client matches", value: confirmedMatches, hint: "From recent listing activity", href: "#radar" },
    { label: "Needs verification", value: verifyCount, hint: "Facts to confirm for client matches", href: "/verify" },
  ];
  // "You" was stored as a placeholder name by the first trial release; it isn't a name.
  const rawFirst = realtorProfile?.name?.trim().split(/\s+/)[0];
  const first = rawFirst && rawFirst !== "You" ? rawFirst : undefined;
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hour12: false }).format(now));
  const greeting = first ? `Good ${hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}, ${first}` : "Today";
  const subtitle = unreadUpdates
    ? `${unreadUpdates} unread update${unreadUpdates === 1 ? "" : "s"} from your clients`
    : tours.some((t) => t.v2Status === "requested")
      ? "A client is waiting on a tour confirmation"
      : null;

  return (
    <div>
      <PageHeader
        title={greeting}
        description={
          <>
            {subtitle ? <span className="block">{subtitle}</span> : null}
            <span className="mt-1 inline-flex flex-wrap items-center gap-2 text-sm">
              {data?.demo ? <Badge tone="caution">Demo activity — fictional</Badge> : null}
              <span className="text-muted" data-briefing-source>Briefing computed from your records — no AI model is configured.</span>
              <span className="text-muted">{data?.lastSuccessfulSyncAt ? `Listings as of ${fmt(data.lastSuccessfulSyncAt)} ET` : error ?? "Loading listing activity…"}</span>
            </span>
          </>
        }
      />

      <TrialGuide />

      <div className="mt-4 grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="group rounded-lg border border-line bg-surface px-3 py-2.5 transition-colors hover:border-line-strong sm:px-4 sm:py-3">
            <p className="tabular-nums text-2xl font-semibold leading-tight text-ink sm:text-[1.6rem]">{s.value}</p>
            <p className="text-xs font-medium leading-snug text-ink sm:text-sm">{s.label}</p>
            {s.hint ? <p className="hidden text-xs text-muted sm:block">{s.hint}</p> : null}
          </Link>
        ))}
      </div>


      <section className="mt-5" aria-labelledby="next-h">
        <h2 id="next-h" className="text-lg font-semibold text-ink">Next up</h2>
        {next.length ? (
          <ol className="mt-2 divide-y divide-line-2 overflow-hidden rounded-lg border border-line bg-surface">
            {next.map((a) => (
              <li key={a.id}>
                <Link href={a.href} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink">{a.title}</span>
                    <span className="block truncate text-sm text-ink-2">{a.reason}</span>
                  </span>
                  {a.at ? <span className="hidden shrink-0 text-xs text-muted sm:inline">{new Date(a.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span> : null}
                  <ArrowRight size={16} className="shrink-0 text-ink-2" aria-hidden />
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 rounded-lg border border-line bg-surface px-4 py-3 text-sm text-ink-2">All caught up. No replies, tour requests or tasks waiting.</p>
        )}
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section id="radar" aria-labelledby="radar-h">
          <div className="flex items-center justify-between">
            <h2 id="radar-h" className="flex items-center gap-2 text-lg font-semibold text-ink"><Radar size={18} /> Opportunity Radar</h2>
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
                            <Link href={`/property/${encodeURIComponent(o.propertyId)}`} className="font-medium underline decoration-line-strong underline-offset-2 hover:text-forest">{p?.address.line1 ?? o.propertyId}</Link>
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

          <h2 className="mt-8 flex items-center gap-2 text-lg font-semibold text-ink"><Bell size={18} /> Priority verification</h2>
          <div className="mt-3"><VerificationQueue limit={4} compact /></div>
        </section>

        <aside className="space-y-6">
          <section aria-labelledby="fu-h">
            <h2 id="fu-h" className="flex items-center gap-2 text-base font-semibold text-ink"><MessageCircle size={16} /> Awaiting your reply</h2>
            {followUps.length ? (
              <ul className="mt-2 space-y-2">
                {followUps.map((f) => (
                  <li key={`${f.ws.id}-${f.propertyId}`}>
                    <Link href={`/workspace/${f.ws.id}?home=${encodeURIComponent(f.propertyId)}`} className="block rounded-lg border border-line bg-surface px-3 py-2 text-sm hover:border-line-strong">
                      <span className="font-medium text-ink">{f.ws.clientName}</span>
                      <span className="block truncate text-xs text-ink-2">“{f.text}”</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">No unanswered client messages.</p>}
          </section>
          <section aria-labelledby="tour-h">
            <h2 id="tour-h" className="flex items-center gap-2 text-base font-semibold text-ink"><CalendarClock size={16} /> Tours</h2>
            {tours.length ? (
              <ul className="mt-2 space-y-2">
                {tours.slice(0, 6).map((t) => (
                  <li key={t.id} className="rounded-lg border border-line bg-surface px-3 py-2 text-sm">
                    <span className="font-medium text-ink">{t.client}</span>{" "}
                    <Badge tone={t.v2Status === "scheduled" ? "confirmed" : "estimated"}>{TOUR_STATUS_V2_LABEL[t.v2Status!]}</Badge>
                    <Link href={`/workspace/${t.wsId}?home=${encodeURIComponent(t.propertyId)}`} className="block text-xs text-ink-2 hover:text-action">
                      {t.v2Status === "scheduled" && t.scheduledFor ? formatWhen(t.scheduledFor) : `Not booked yet${t.preferredTimes ? ` · prefers “${formatPreferredTimes(t.preferredTimes)}”` : ""} — confirm a time`}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">No open tours.</p>}
          </section>
          <section aria-labelledby="task-h">
            <h2 id="task-h" className="flex items-center gap-2 text-base font-semibold text-ink"><ListTodo size={16} /> Tasks</h2>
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
