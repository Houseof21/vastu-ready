"use client";

import * as React from "react";
import Link from "next/link";
import { Copy } from "lucide-react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { CriteriaBuilder } from "@/components/search/criteria-builder";
import { MatchResults } from "@/components/search/match-results";
import { useAllProperties } from "@/lib/use-scored";
import { useMatches } from "@/lib/use-matches";
import { canSave, describeCriteria, emptyCriteria, type SearchCriteria } from "@/domain/criteria";
import { STAGES, STAGE_LABEL, type Stage } from "@/domain/crm";
import * as repo from "@/lib/shared-client-repo";

type Tab = "profile" | "matches" | "notes" | "people";

/**
 * Shared client workspace backed by Supabase (RLS). The same page serves agents
 * and client members; agent-only tabs aren't rendered for members AND the
 * database never returns their rows to members.
 */
export function SharedClientView({ id }: { id: string }) {
  const [data, setData] = React.useState<repo.SharedClient | { error: string } | null>(null);
  const [tab, setTab] = React.useState<Tab>("profile");
  const [msg, setMsg] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<SearchCriteria | null>(null);
  const props = useAllProperties();
  const reload = React.useCallback(async () => setData(await repo.loadSharedClient(id)), [id]);
  React.useEffect(() => {
    void (async () => {
      await Promise.resolve();
      await reload();
    })();
  }, [reload]);
  const criteria = data && !("error" in data) ? (data.profile?.criteria ?? emptyCriteria()) : emptyCriteria();
  const buckets = useMatches(criteria, props);

  if (!data) return <p className="text-muted">Loading…</p>;
  if ("error" in data) return <Card><CardBody className="text-sm text-ink-2">{data.error}</CardBody></Card>;
  const d = data;
  const agent = d.role === "agent";
  const who = (uid: string | null) => (uid === d.me ? "You" : uid === d.client.assigned_agent_id ? "Agent" : d.members.some((m) => m.user_id === uid) ? "Client" : "Team member");
  const act = async (p: Promise<string | null>, ok?: string) => {
    const e = await p;
    setMsg(e ?? ok ?? null);
    await reload();
  };
  const shared = new Set(d.homes.map((h) => h.property_id));

  const tabs: { key: Tab; label: string; agentOnly?: boolean }[] = [
    { key: "profile", label: "Search profile" },
    { key: "matches", label: "Matches" },
    { key: "notes", label: "Private notes", agentOnly: true },
    { key: "people", label: "People" },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Eyebrow>{agent ? "Client · shared workspace" : "Your home search"}</Eyebrow>
          <h1 className="font-display text-3xl font-semibold text-ink">{d.client.display_name}</h1>
          <Link href={`/workspace/${id}`} className="mt-2 inline-flex min-h-11 items-center rounded-sm bg-action px-4 text-sm font-semibold text-on-action md:min-h-9">
            Open shared workspace ({d.homes.length} {d.homes.length === 1 ? "home" : "homes"})
          </Link>
        </div>
        {agent ? (
          <label className="text-sm text-ink-2">Stage{" "}
            <select value={d.client.stage} onChange={(e) => act(repo.setStage(id, e.target.value as Stage))} className="rounded border border-line bg-surface px-2 py-1 text-sm">
              {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
            </select>
          </label>
        ) : <Badge tone="info">Client view</Badge>}
      </div>
      {msg ? <p className="mt-2 text-sm text-ink-2" role="status">{msg}</p> : null}

      <div role="tablist" className="mt-4 flex flex-wrap gap-1 border-b border-line">
        {tabs.filter((t) => agent || !t.agentOnly).map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === t.key ? "border-forest text-forest" : "border-transparent text-ink-2"}`}>{t.label}</button>
        ))}
      </div>

      <div className="mt-5">
        {tab === "profile" ? (
          draft ? (
            <div className="space-y-3">
              <CriteriaBuilder value={draft} onChange={setDraft} />
              <div className="flex gap-2">
                <Button disabled={!canSave(draft)} onClick={async () => { await act(repo.saveProfileRevision(id, draft, (d.profile?.version ?? 0) + 1), "Saved as a new version."); setDraft(null); }}>Save new version</Button>
                <Button variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
              </div>
            </div>
          ) : (
            <Card>
              <CardBody>
                <p className="text-sm text-ink">{d.profile ? describeCriteria(d.profile.criteria, 12) : "No search profile yet."}</p>
                {d.profile ? <p className="mt-1 text-xs text-muted">Version {d.profile.version} · edited by {who(d.profile.updated_by)} · {new Date(d.profile.updated_at).toLocaleString()}</p> : null}
                <Button size="sm" className="mt-3" variant="secondary" onClick={() => setDraft(d.profile?.criteria ?? emptyCriteria())}>Edit</Button>
                {d.history.length > 1 ? (
                  <ul className="mt-3 text-xs text-ink-2">{d.history.slice(1, 8).map((h) => <li key={h.version}>v{h.version} · {who(h.updated_by)} · {new Date(h.updated_at).toLocaleString()}</li>)}</ul>
                ) : null}
              </CardBody>
            </Card>
          )
        ) : null}

        {tab === "matches" ? (
          <div>
            <MatchResults buckets={buckets} />
            <p className="mt-3 text-xs text-muted">Shared homes, ratings, tours and conversations are in the shared workspace.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {[...buckets.confirmed, ...buckets.potential].filter((m) => !shared.has(m.id)).slice(0, 8).map((m) => (
                <Button key={m.id} size="sm" variant="secondary" onClick={() => act(repo.shareHome(id, m.id), "Shared.")}>Share {m.property.address.line1}</Button>
              ))}
            </div>
          </div>
        ) : null}

        {tab === "notes" && agent ? (
          <div className="space-y-3">
            <p className="text-xs text-muted">Visible only to you and your team&apos;s owners/admins — never to the client.</p>
            <CommentBox placeholder="Private note" onSend={(t) => act(repo.addNote(id, t))} />
            <ul className="space-y-1 text-sm">{d.notes.map((n) => <li key={n.id} className="rounded border border-line bg-surface px-3 py-2"><span className="text-xs text-muted">{new Date(n.created_at).toLocaleString()}</span><br />{n.body}</li>)}</ul>
            <Eyebrow className="pt-3">Tasks</Eyebrow>
            <CommentBox placeholder="New task" onSend={(t) => act(repo.addTask(id, t))} />
            <ul className="space-y-1 text-sm">{d.tasks.map((t) => <li key={t.id}><label className="flex items-center gap-2"><input type="checkbox" checked={t.done} onChange={(e) => act(repo.toggleTask(t.id, e.target.checked))} /> {t.title}</label></li>)}</ul>
          </div>
        ) : null}

        {tab === "people" ? <People d={d} agent={agent} onMsg={setMsg} /> : null}
      </div>
    </div>
  );
}

function People({ d, agent, onMsg }: { d: repo.SharedClient; agent: boolean; onMsg: (m: string | null) => void }) {
  const [link, setLink] = React.useState<string | null>(null);
  return (
    <Card>
      <CardBody>
        <ul className="text-sm text-ink-2">
          <li>Agent{d.client.assigned_agent_id === d.me ? " (you)" : ""}</li>
          {d.members.map((m) => <li key={m.user_id}>{m.user_id === d.me ? "You" : "Client"} · {m.role}</li>)}
        </ul>
        {agent ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {(["buyer", "household"] as const).map((r) => (
              <Button key={r} size="sm" variant="secondary" onClick={async () => { const x = await repo.createClientInvite(d.client.id, r); setLink(x.token ? `${location.origin}/join?token=${x.token}` : null); onMsg(x.error ?? null); }}>
                Invite {r === "buyer" ? "buyer" : "household member"}
              </Button>
            ))}
            {link ? (
              <button className="inline-flex items-center gap-1 rounded bg-surface-2 px-2 py-1 text-xs" onClick={() => navigator.clipboard.writeText(link).catch(() => undefined)}>
                <Copy size={12} /> {link.slice(0, 48)}…
              </button>
            ) : null}
          </div>
        ) : null}
        {link ? <p className="mt-1 text-xs text-muted">Single-use, expires in 7 days. Share it yourself.</p> : null}
      </CardBody>
    </Card>
  );
}

function CommentBox({ onSend, placeholder = "Add a comment" }: { onSend: (t: string) => void; placeholder?: string }) {
  const [t, setT] = React.useState("");
  return (
    <div className="mt-2 flex gap-2">
      <input value={t} onChange={(e) => setT(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm" />
      <Button size="sm" variant="secondary" disabled={!t.trim()} onClick={() => { onSend(t.trim()); setT(""); }}>Add</Button>
    </div>
  );
}
