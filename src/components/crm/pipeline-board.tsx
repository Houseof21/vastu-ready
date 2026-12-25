"use client";

import * as React from "react";
import Link from "next/link";
import { Card, CardBody, Badge } from "@/components/ui/primitives";
import { useUserState } from "@/components/providers/user-state";
import { useNow } from "@/lib/use-matches";
import { STAGES, STAGE_LABEL, clientSignals, crmOf, clientStage, moveStage, pipelineCounts, type Stage } from "@/domain/crm";

const nowMs = () => Date.now();

/**
 * Agent pipeline: clients by stage with real next-step signals. Stage changes are
 * explicit and recorded; nothing advances automatically.
 */
export function PipelineBoard() {
  const { workspaces, upsertWorkspace, savedSearches } = useUserState();
  const now = useNow();
  const counts = pipelineCounts(workspaces);
  const visible = STAGES.filter((s) => s !== "archived" || counts.archived > 0);

  return (
    <div>
      <h1 className="font-display text-[1.75rem] font-semibold tracking-tight text-ink md:text-[2rem]">Pipeline</h1>
      <p className="mt-1 text-sm text-ink-2">Each client&apos;s stage changes only when you move it. Signals come from messages, tours, tasks and contact history.</p>
      {!workspaces.length ? (
        <Card className="mt-6"><CardBody className="text-sm text-ink-2">No clients yet. Add one from <Link href="/clients" className="text-forest underline underline-offset-2">Clients</Link> or run a <Link href="/intake" className="text-forest underline underline-offset-2">client intake</Link>.</CardBody></Card>
      ) : (
        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {visible.map((stage) => {
            const list = workspaces.filter((w) => clientStage(w) === stage);
            return (
              <section key={stage} aria-labelledby={`st-${stage}`} className="rounded-lg border border-line bg-surface-2 p-3">
                <h2 id={`st-${stage}`} className="flex items-center justify-between text-sm font-semibold text-ink">
                  {STAGE_LABEL[stage]} <Badge tone="neutral">{counts[stage]}</Badge>
                </h2>
                <ul className="mt-2 space-y-2">
                  {list.map((w) => {
                    const c = crmOf(w);
                    const signals = clientSignals(w, { now, hasProfile: savedSearches.some((s) => s.workspaceId === w.id) });
                    return (
                      <li key={w.id} className="rounded-lg border border-line bg-surface p-2.5">
                        <Link href={`/workspace/${w.id}`} className="text-sm font-medium text-ink hover:text-forest">{w.clientName}</Link>
                        <p className="text-xs text-muted">{c.leadSource ? `Source: ${c.leadSource} · ` : ""}{c.consent.contact ? "Contact consent on file" : "No contact consent recorded"}</p>
                        {signals.length ? (
                          <ul className="mt-1 space-y-0.5">{signals.slice(0, 3).map((s) => <li key={s.kind} className="text-xs text-ink-2">• {s.text}</li>)}</ul>
                        ) : null}
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <label className="text-xs text-ink-2">
                            Move to{" "}
                            <select
                              value={c.stage}
                              onChange={(e) => upsertWorkspace({ ...w, crm: moveStage(c, e.target.value as Stage, nowMs()) })}
                              className="rounded border border-line bg-surface px-1.5 py-0.5 text-xs"
                            >
                              {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
                            </select>
                          </label>
                          <button className="text-xs text-forest underline underline-offset-2" onClick={() => upsertWorkspace({ ...w, crm: { ...c, lastContactAt: nowMs() } })}>Log contact</button>
                        </div>
                      </li>
                    );
                  })}
                  {!list.length ? <li className="text-xs text-muted">None</li> : null}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
