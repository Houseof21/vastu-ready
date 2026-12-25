"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, XCircle, HelpCircle, Copy, ClipboardList } from "lucide-react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { useClientProfiles, useEvidenceFn } from "@/lib/use-evidence";
import { useNow } from "@/lib/use-matches";
import { criteriaOf } from "@/domain/criteria";
import { preTourChecklist, preTourText } from "@/domain/pretour";
import type { Property } from "@/domain/property";
import type { FieldKey } from "@/domain/evidence";
import { VerifyForm } from "@/components/verify/verify-form";

const ICON = {
  pass: <CheckCircle2 size={14} className="text-good" aria-label="Meets" />,
  fail: <XCircle size={14} className="text-concern" aria-label="Fails" />,
  confirm: <HelpCircle size={14} className="text-caution" aria-label="Needs confirmation" />,
};

/** Pre-tour qualification for this home against a chosen client/search profile. */
export function PreTourPanel({ property }: { property: Property }) {
  const { savedSearches } = useUserState();
  const clients = useClientProfiles();
  const evidenceFn = useEvidenceFn();
  const now = useNow();
  const options = React.useMemo(
    () => [
      ...clients.map((c) => ({ id: c.profileId, label: c.clientName, criteria: c.criteria })),
      ...savedSearches.filter((s) => !s.workspaceId).map((s) => ({ id: s.id, label: `My search: ${s.name}`, criteria: criteriaOf(s) })),
    ],
    [clients, savedSearches],
  );
  const [sel, setSel] = React.useState<string>("");
  const [recording, setRecording] = React.useState<FieldKey | null>(null);
  const [copied, setCopied] = React.useState(false);
  const chosen = options.find((o) => o.id === sel) ?? options[0];

  if (!chosen) return null; // no profiles → nothing to qualify against
  const t = preTourChecklist(chosen.criteria, evidenceFn(property), { now });

  return (
    <Card className="mt-6">
      <CardBody>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Eyebrow className="flex items-center gap-1.5"><ClipboardList size={13} /> Pre-tour checklist</Eyebrow>
          <label className="text-xs text-ink-2">
            For{" "}
            <select value={chosen.id} onChange={(e) => setSel(e.target.value)} className="rounded border border-line bg-surface px-2 py-1 text-sm">
              {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </label>
        </div>
        <p className="mt-2 flex items-center gap-2 text-sm text-ink">
          <Badge tone={t.match.bucket === "confirmed" ? "good" : t.match.bucket === "potential" ? "caution" : "concern"}>
            {t.match.bucket === "confirmed" ? "Qualified" : t.match.bucket === "potential" ? "Needs confirmation" : "Doesn't qualify"}
          </Badge>
          {t.verdict}
        </p>
        <ul className="mt-3 space-y-1.5">
          {t.mustHaves.map((m, i) => (
            <li key={i} className="flex flex-wrap items-start gap-2 text-sm">
              {ICON[m.status]}
              <span className="text-ink-2">{m.detail}</span>
              <span className="text-xs text-muted">[{m.source}]</span>
              {m.status === "confirm" ? (
                <button
                  className="text-xs font-medium text-forest underline underline-offset-2"
                  onClick={() => setRecording(t.match.rules.filter((r) => r.hard)[i]?.field ?? null)}
                >
                  Record answer
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        {recording ? <div className="mt-3"><VerifyForm propertyId={property.id} field={recording} onDone={() => setRecording(null)} /></div> : null}
        {t.preferences.length ? (
          <p className="mt-3 text-xs text-ink-2">
            Preferences: {t.preferences.filter((p) => p.status === "pass").length} of {t.preferences.length} met
            {t.match.preferenceScore != null ? ` (${t.match.preferenceScore}%)` : ""}. Unknown preferences don&apos;t count as met.
          </p>
        ) : null}
        {t.questions.length ? (
          <div className="mt-4">
            <p className="text-sm font-medium text-ink">Questions for the listing agent</p>
            <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm text-ink-2">
              {t.questions.map((q) => <li key={q.field}>{q.question}</li>)}
            </ol>
          </div>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(preTourText(property, chosen.label, t));
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            <Copy size={13} /> {copied ? "Copied" : "Copy checklist"}
          </Button>
          <Link href={`/report/${encodeURIComponent(property.id)}`} className="text-sm font-medium text-forest underline underline-offset-2">Printable report</Link>
          <span className="text-xs text-muted">You send it yourself — nothing is emailed automatically. Remote checks don&apos;t replace an inspection.</span>
        </div>
      </CardBody>
    </Card>
  );
}
