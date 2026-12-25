"use client";

import * as React from "react";
import Link from "next/link";
import { ClipboardCheck, Copy, History, Users } from "lucide-react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { useAllProperties } from "@/lib/use-scored";
import { useClientProfiles } from "@/lib/use-evidence";
import { seedDemoClients } from "@/lib/demo-clients";
import { useNow } from "@/lib/use-matches";
import { buildVerificationQueue, auditTrail, listingAgentQuestions, METHOD_LABEL, type VerificationTask } from "@/domain/verification";
import { VerifyForm } from "./verify-form";

const STATE_LABEL: Record<string, string> = { unknown: "Unknown", estimated: "Estimated only", conflicting: "Sources disagree", reported: "Reported", confirmed: "Confirmed" };

/**
 * Verification queue: attributes that block the most potential client matches,
 * with the exact question to ask and an inline way to record the answer.
 */
export function VerificationQueue({ limit, compact = false }: { limit?: number; compact?: boolean }) {
  const { verifications, upsertWorkspace, upsertSavedSearch, realtorProfile } = useUserState();
  const props = useAllProperties();
  const profiles = useClientProfiles();
  const now = useNow();
  const [open, setOpen] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState<string | null>(null);

  const queue = React.useMemo(
    () => buildVerificationQueue(props, profiles.map((p) => ({ profileId: p.profileId, clientName: p.clientName, criteria: p.criteria })), verifications, { now }),
    [props, profiles, verifications, now],
  );
  const shown = limit ? queue.slice(0, limit) : queue;
  const byProp = new Map(props.map((p) => [p.id, p]));

  if (!profiles.length) {
    return (
      <Card>
        <CardBody className="text-sm text-ink-2">
          <p>The queue lists details to confirm for homes that could fit your clients. Link a saved search to a client workspace to start.</p>
          <Button
            size="sm"
            variant="secondary"
            className="mt-3"
            onClick={() => {
              const d = seedDemoClients(realtorProfile?.name || "Your Agent");
              d.workspaces.forEach(upsertWorkspace);
              d.searches.forEach(upsertSavedSearch);
            }}
          >
            Load 2 fictional demo clients
          </Button>
        </CardBody>
      </Card>
    );
  }
  if (!queue.length) {
    return <Card><CardBody className="text-sm text-ink-2">Nothing waiting on verification — every potential match is resolved.</CardBody></Card>;
  }

  async function copyQuestions(t: VerificationTask) {
    const p = byProp.get(t.propertyId);
    const fields = queue.filter((x) => x.propertyId === t.propertyId).map((x) => x.field);
    const text = [
      `Questions about ${p?.address.line1 ?? t.propertyId}${p?.isDemo ? " (fictional demo home)" : ""}:`,
      ...listingAgentQuestions(fields).map((q, i) => `${i + 1}. ${q.question}`),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(t.propertyId);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="space-y-3">
      {shown.map((t) => {
        const p = byProp.get(t.propertyId);
        const key = `${t.propertyId}|${t.field}`;
        const history = auditTrail(verifications, t.propertyId, t.field);
        const q = listingAgentQuestions([t.field])[0];
        return (
          <Card key={key}>
            <CardBody>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={t.state === "conflicting" ? "concern" : "caution"}>{STATE_LABEL[t.state] ?? t.state}</Badge>
                    {t.stale ? <Badge tone="caution">Verification is stale</Badge> : null}
                    <span className="inline-flex items-center gap-1 text-xs text-ink-2"><Users size={12} /> {t.clients.length} client{t.clients.length === 1 ? "" : "s"} waiting</span>
                  </div>
                  <p className="mt-1 font-medium text-ink">
                    {t.label} ·{" "}
                    <Link href={`/property/${encodeURIComponent(t.propertyId)}`} className="text-forest underline underline-offset-2">{p?.address.line1 ?? t.propertyId}</Link>
                    {p?.isDemo ? <span className="text-xs text-muted"> (fictional)</span> : null}
                  </p>
                  {!compact ? (
                    <>
                      <p className="text-xs text-ink-2">Ask: “{q.question}”</p>
                      {t.conflicts?.length ? (
                        <p className="text-xs text-concern">Recorded values: {String(t.currentValue)} vs {t.conflicts.map((c) => `${String(c.value)} (${c.source})`).join(", ")}</p>
                      ) : null}
                      <p className="text-xs text-muted">Waiting: {t.clients.join(", ")} · {t.remainingOnProperty} open item(s) on this home</p>
                    </>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {!compact ? (
                    <Button size="sm" variant="ghost" onClick={() => copyQuestions(t)}>
                      <Copy size={13} /> {copied === t.propertyId ? "Copied" : "Copy questions"}
                    </Button>
                  ) : null}
                  <Button size="sm" variant="secondary" onClick={() => setOpen((o) => (o === key ? null : key))}>
                    <ClipboardCheck size={13} /> Record answer
                  </Button>
                </div>
              </div>
              {open === key ? (
                <div className="mt-3 space-y-2">
                  <VerifyForm propertyId={t.propertyId} field={t.field} onDone={() => setOpen(null)} />
                  {history.length ? (
                    <div>
                      <Eyebrow className="flex items-center gap-1"><History size={12} /> Audit trail</Eyebrow>
                      <ul className="mt-1 space-y-0.5 text-xs text-ink-2">
                        {history.map((h) => (
                          <li key={h.id}>{new Date(h.at).toLocaleString()} — {String(h.value)} · {METHOD_LABEL[h.method]} · {h.by}{h.note ? ` · ${h.note}` : ""}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </CardBody>
          </Card>
        );
      })}
      {limit && queue.length > limit ? <Link href="/verify" className="text-sm font-medium text-forest underline underline-offset-2">View all {queue.length} items →</Link> : null}
    </div>
  );
}
