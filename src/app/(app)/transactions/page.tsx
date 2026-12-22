"use client";

import * as React from "react";
import Link from "next/link";
import { FileCheck2 } from "lucide-react";
import { useUserState } from "@/components/providers/user-state";
import { useAllProperties } from "@/lib/use-scored";
import { useNow } from "@/lib/use-matches";
import { itemState, todayInET, type ItemState } from "@/domain/transaction";
import { EmptyState, PageHeader } from "@/components/ui/status";
import { cn } from "@/lib/cn";

const STATE: Record<ItemState, { label: string; cls: string }> = {
  overdue: { label: "Overdue", cls: "bg-fail-soft text-fail" },
  due_soon: { label: "Due soon", cls: "bg-review-soft text-review" },
  scheduled: { label: "Scheduled", cls: "bg-estimated-soft text-estimated" },
  no_date: { label: "No date entered", cls: "bg-unknown-soft text-unknown" },
  done: { label: "Done", cls: "bg-confirmed-soft text-confirmed" },
};
const STATUS: Record<string, string> = {
  offer_prep: "Preparing offer",
  offer_submitted: "Offer submitted",
  under_contract: "Under contract",
  closed: "Closed",
  terminated: "Terminated",
};

/**
 * Every active transaction across clients, with the next milestones first. Dates
 * appear only where someone entered them from a real document — nothing here
 * generates a legal timeline.
 */
export default function TransactionsPage() {
  const { workspaces } = useUserState();
  const props = useAllProperties();
  const now = useNow();
  const today = todayInET(now);
  const txs = workspaces.filter((w) => w.transaction).map((w) => ({ w, tx: w.transaction! }));
  const open = txs.filter(({ tx }) => tx.status !== "closed" && tx.status !== "terminated");
  const done = txs.filter(({ tx }) => tx.status === "closed" || tx.status === "terminated");
  const rank: Record<ItemState, number> = { overdue: 0, due_soon: 1, scheduled: 2, no_date: 3, done: 4 };

  return (
    <div className="container-page max-w-5xl py-6">
      <PageHeader title="Transactions" description="Milestones you've entered for each client under offer or contract. Dates come only from contracts, lenders or attorneys — never generated." />
      {txs.length === 0 ? (
        <EmptyState
          className="mt-6"
          icon={<FileCheck2 size={20} />}
          title="No transactions yet"
          body={<>Start one from a client&apos;s workspace (Client details → Transaction) when an offer is being prepared. <Link href="/clients" className="font-medium text-action underline">Go to Clients</Link></>}
        />
      ) : (
        <div className="mt-6 space-y-6">
          {[...open, ...done].map(({ w, tx }) => {
            const addr = props.find((p) => p.id === tx.propertyId)?.address.line1 ?? "Home not selected";
            const items = [...tx.items].sort((a, b) => rank[itemState(a, today)] - rank[itemState(b, today)] || (a.due ?? "9").localeCompare(b.due ?? "9"));
            const doneCount = tx.items.filter((i) => i.done).length;
            return (
              <section key={w.id} aria-label={`${w.clientName} transaction`} className="overflow-hidden rounded-lg border border-line bg-surface">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line-2 px-4 py-3">
                  <div>
                    <h2 className="font-semibold text-ink">{w.clientName}</h2>
                    <p className="text-xs text-ink-2">
                      {addr} · {STATUS[tx.status] ?? tx.status} · {doneCount}/{tx.items.length} done
                    </p>
                  </div>
                  <Link href={`/workspace/${w.id}`} className="inline-flex min-h-10 items-center rounded-sm border border-line-strong px-3 text-sm font-medium text-ink hover:bg-surface-2">
                    Open workspace
                  </Link>
                </header>
                <ul className="divide-y divide-line-2">
                  {items.map((it) => {
                    const st = itemState(it, today);
                    return (
                      <li key={it.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                        <span className={cn("min-w-0", it.done ? "text-ink-2 line-through" : "text-ink")}>
                          {it.title}
                          <span className="ml-2 text-xs text-muted">· {it.owner}</span>
                        </span>
                        <span className="flex items-center gap-2 text-xs text-ink-2">
                          {it.due ? `${it.due}${it.dueSource ? ` (from ${it.dueSource})` : ""}` : null}
                          <span className={cn("rounded-pill px-2 py-0.5 font-semibold", STATE[st].cls)}>{STATE[st].label}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
