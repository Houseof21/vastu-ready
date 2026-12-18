"use client";

import * as React from "react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useAllProperties } from "@/lib/use-scored";
import { itemState, newTransaction, setDue, todayInET, toggleDone, type DateSource } from "@/domain/transaction";
import type { Workspace } from "@/domain/workspace";

const nowMs = () => Date.now();
const STATE_TONE = { done: "good", overdue: "concern", due_soon: "caution", scheduled: "neutral", no_date: "neutral" } as const;
const STATE_LABEL = { done: "Done", overdue: "Past date", due_soon: "Due soon", scheduled: "Scheduled", no_date: "No date entered" } as const;

/** Agent-only transaction checklist. Dates come from the actual documents, with their source. */
export function TransactionTab({ ws, update }: { ws: Workspace; update: (m: (w: Workspace) => Workspace) => void }) {
  const props = useAllProperties();
  const [pid, setPid] = React.useState(ws.sharedHomes[0]?.propertyId ?? "");
  const [src, setSrc] = React.useState<DateSource>("contract");
  const tx = ws.transaction;
  const today = todayInET(nowMs());
  if (!tx) {
    return (
      <Card>
        <CardBody>
          <Eyebrow>Transaction</Eyebrow>
          <p className="mt-1 text-sm text-ink-2">Start a checklist once there&apos;s an offer. Enter dates from the contract and lender — the app doesn&apos;t assume any deadlines.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <select value={pid} onChange={(e) => setPid(e.target.value)} aria-label="Property" className="rounded border border-line bg-surface px-2 py-1 text-sm">
              <option value="">No property selected</option>
              {ws.sharedHomes.map((h) => <option key={h.propertyId} value={h.propertyId}>{props.find((p) => p.id === h.propertyId)?.address.line1 ?? h.propertyId}</option>)}
            </select>
            <Button size="sm" onClick={() => update((w) => ({ ...w, transaction: newTransaction(pid || null, nowMs()) }))}>Start checklist</Button>
          </div>
        </CardBody>
      </Card>
    );
  }
  return (
    <Card>
      <CardBody>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Eyebrow>Transaction · {props.find((p) => p.id === tx.propertyId)?.address.line1 ?? "No property"}</Eyebrow>
          <label className="text-xs text-ink-2">Dates come from{" "}
            <select value={src} onChange={(e) => setSrc(e.target.value as DateSource)} className="rounded border border-line bg-surface px-1.5 py-0.5">
              {(["contract", "lender", "attorney", "agent", "other"] as DateSource[]).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
        </div>
        <ul className="mt-3 divide-y divide-line-2">
          {tx.items.map((it) => {
            const st = itemState(it, today);
            return (
              <li key={it.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input type="checkbox" checked={it.done} onChange={() => update((w) => ({ ...w, transaction: toggleDone(w.transaction!, it.id, nowMs()) }))} />
                  {it.title}
                </label>
                <span className="flex items-center gap-2">
                  <input type="date" aria-label={`${it.title} date`} value={it.due ?? ""} onChange={(e) => update((w) => ({ ...w, transaction: setDue(w.transaction!, it.id, e.target.value || null, e.target.value ? src : null, nowMs()) }))} className="rounded border border-line bg-surface px-1.5 py-0.5 text-xs" />
                  {it.dueSource ? <span className="text-xs text-muted">from {it.dueSource}</span> : null}
                  <Badge tone={STATE_TONE[st]}>{STATE_LABEL[st]}</Badge>
                </span>
              </li>
            );
          })}
        </ul>
        <details className="mt-3 text-xs text-ink-2">
          <summary className="cursor-pointer">History ({tx.history.length})</summary>
          <ul className="mt-1 space-y-0.5">{[...tx.history].reverse().map((h, i) => <li key={i}>{new Date(h.at).toLocaleString()} — {h.text}</li>)}</ul>
        </details>
        <p className="mt-2 text-xs text-muted">This tracks tasks you enter; it isn&apos;t legal advice and doesn&apos;t create or submit documents.</p>
      </CardBody>
    </Card>
  );
}
