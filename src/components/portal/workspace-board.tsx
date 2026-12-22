"use client";

import * as React from "react";
import { ListChecks, Lock, Users } from "lucide-react";
import { HouseholdPanel } from "./household-panel";
import { FeedbackSuggestions } from "./feedback-suggestions";
import { TransactionTab } from "./transaction-tab";
import { Button } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { clientView, type Workspace, type WorkspaceActor } from "@/domain/workspace";

type Tab = "household" | "tasks" | "notes" | "transaction";

/**
 * Client details that sit beside the shared home feed: household profiles for
 * everyone, plus agent-only tasks, private notes and the transaction checklist.
 * Homes, ratings, tours and conversations live in the shared workspace
 * (components/workspace). When the actor is the client, agent-only tabs are not
 * rendered and data is read through `clientView`.
 */
export function WorkspaceExtras({ workspaceId, actor }: { workspaceId: string; actor: WorkspaceActor }) {
  const { workspaces, updateWorkspace } = useUserState();
  const ws = workspaces.find((w) => w.id === workspaceId);
  const isClient = actor === "client";
  const [tab, setTab] = React.useState<Tab>("household");
  if (!ws) return null;

  const tabs: { key: Tab; label: string; icon: React.ReactNode; agentOnly?: boolean }[] = [
    { key: "household", label: "Household", icon: <Users size={16} aria-hidden /> },
    { key: "tasks", label: "Tasks", icon: <ListChecks size={16} aria-hidden />, agentOnly: true },
    { key: "notes", label: "Private notes", icon: <Lock size={16} aria-hidden />, agentOnly: true },
    { key: "transaction", label: "Transaction", icon: <ListChecks size={16} aria-hidden />, agentOnly: true },
  ];
  const visible = tabs.filter((t) => !t.agentOnly || !isClient);
  const update = (mut: (w: Workspace) => Workspace) => updateWorkspace(ws.id, mut);

  return (
    <section aria-label="Client details" className="min-w-0 rounded-lg border border-line bg-surface p-4 md:p-5">
      {!isClient ? <FeedbackSuggestions ws={ws} /> : null}
      <div role="tablist" aria-label="Client details" className="flex flex-wrap gap-1 border-b border-line-2 pb-2">
        {visible.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-sm px-3 text-sm font-medium ${tab === t.key ? "bg-selected text-selected-text" : "text-ink-2 hover:bg-surface-2"}`}
          >
            {t.icon} {t.label}
            {t.agentOnly ? <span className="sr-only"> (agent only)</span> : null}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {tab === "household" ? <HouseholdPanel ws={isClient ? (clientView(ws) as Workspace) : ws} actor={actor} update={update} /> : null}
        {tab === "tasks" && !isClient ? <TasksTab ws={ws} actor={actor} update={update} /> : null}
        {tab === "notes" && !isClient ? <NotesTab ws={ws} update={update} /> : null}
        {tab === "transaction" && !isClient ? <TransactionTab ws={ws} update={update} /> : null}
      </div>
    </section>
  );
}

function TasksTab({ ws, actor, update }: { ws: Workspace; actor: WorkspaceActor; update: (m: (w: Workspace) => Workspace) => void }) {
  const [title, setTitle] = React.useState("");
  return (
    <div>
      <ul className="space-y-1.5">
        {ws.tasks.map((t) => (
          <li key={t.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={t.done} onChange={() => update((w) => ({ ...w, tasks: w.tasks.map((x) => x.id === t.id ? { ...x, done: !x.done } : x) }))} />
            <span className={t.done ? "text-muted line-through" : "text-ink"}>{t.title}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New task…" className="flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm" />
        <Button variant="secondary" size="sm" onClick={() => { if (title.trim()) { update((w) => ({ ...w, tasks: [...w.tasks, { id: `k-${Date.now()}`, title: title.trim(), done: false, by: actor, at: Date.now() }] })); setTitle(""); } }}>Add</Button>
      </div>
    </div>
  );
}

function NotesTab({ ws, update }: { ws: Workspace; update: (m: (w: Workspace) => Workspace) => void }) {
  const [text, setText] = React.useState("");
  return (
    <div>
      <div className="mb-3 flex items-start gap-2 rounded-md border border-[color:var(--color-caution-soft)] bg-caution-soft/40 p-3 text-xs text-ink-2">
        <Lock size={14} className="mt-0.5 shrink-0 text-caution" /> Private to you. Clients never see these notes.
      </div>
      <ul className="space-y-1.5">
        {ws.realtorPrivateNotes.map((n) => (
          <li key={n.id} className="rounded-lg border border-line bg-surface p-3 text-sm text-ink-2">{n.text}</li>
        ))}
      </ul>
      <div className="mt-3 flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a private note…" className="flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm" />
        <Button variant="secondary" size="sm" onClick={() => { if (text.trim()) { update((w) => ({ ...w, realtorPrivateNotes: [...w.realtorPrivateNotes, { id: `p-${Date.now()}`, text: text.trim(), at: Date.now() }] })); setText(""); } }}>Add</Button>
      </div>
    </div>
  );
}
