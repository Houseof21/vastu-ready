"use client";

import * as React from "react";
import Link from "next/link";
import { Heart, ThumbsUp, X, Copy } from "lucide-react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { CriteriaBuilder } from "@/components/search/criteria-builder";
import { MatchResults } from "@/components/search/match-results";
import { PassReasons } from "@/components/portal/pass-reasons";
import { useAllProperties } from "@/lib/use-scored";
import { useMatches } from "@/lib/use-matches";
import { canSave, describeCriteria, emptyCriteria, type SearchCriteria } from "@/domain/criteria";
import { STAGES, STAGE_LABEL, type Stage } from "@/domain/crm";
import type { PassReason } from "@/domain/feedback";
import * as repo from "@/lib/shared-client-repo";

type Tab = "profile" | "matches" | "homes" | "tours" | "notes" | "people";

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
  const byId = new Map(props.map((p) => [p.id, p]));
  const shared = new Set(d.homes.map((h) => h.property_id));

  const tabs: { key: Tab; label: string; agentOnly?: boolean }[] = [
    { key: "profile", label: "Search profile" },
    { key: "matches", label: "Matches" },
    { key: "homes", label: `Shared homes (${d.homes.length})` },
    { key: "tours", label: `Tours (${d.tours.length})` },
    { key: "notes", label: "Private notes", agentOnly: true },
    { key: "people", label: "People" },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Eyebrow>{agent ? "Client · shared workspace" : "Your home search"}</Eyebrow>
          <h1 className="font-display text-3xl font-semibold text-ink">{d.client.display_name}</h1>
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
            <p className="mt-3 text-xs text-muted">Open a home to see details; share it from the Shared homes tab or below.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {[...buckets.confirmed, ...buckets.potential].filter((m) => !shared.has(m.id)).slice(0, 8).map((m) => (
                <Button key={m.id} size="sm" variant="secondary" onClick={() => act(repo.shareHome(id, m.id), "Shared.")}>Share {m.property.address.line1}</Button>
              ))}
            </div>
          </div>
        ) : null}

        {tab === "homes" ? (
          <div className="space-y-3">
            {d.homes.map((h) => {
              const p = byId.get(h.property_id);
              const mine = d.reactions.find((r) => r.property_id === h.property_id && r.user_id === d.me);
              return (
                <Card key={h.property_id}>
                  <CardBody>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <Link href={`/property/${encodeURIComponent(h.property_id)}`} className="font-medium text-ink hover:text-forest">{p?.address.line1 ?? h.property_id}</Link>
                        <p className="text-xs text-muted">Shared by {who(h.added_by)}{p?.isDemo ? " · fictional demo home" : ""}</p>
                        <p className="text-xs text-ink-2">
                          {d.reactions.filter((r) => r.property_id === h.property_id).map((r) => `${who(r.user_id)}: ${r.reaction}${r.pass_reasons.length ? ` (${r.pass_reasons.join(", ")})` : ""}`).join(" · ")}
                        </p>
                      </div>
                      <div className="flex gap-1">
                        {(["love", "like", "pass"] as const).map((r) => (
                          <button key={r} aria-label={r} aria-pressed={mine?.reaction === r} onClick={() => act(repo.react(id, h.property_id, r, mine?.pass_reasons ?? []))} className={`grid h-8 w-8 place-items-center rounded-full border ${mine?.reaction === r ? "border-forest bg-sage-soft text-forest" : "border-line text-ink-2"}`}>
                            {r === "love" ? <Heart size={14} /> : r === "like" ? <ThumbsUp size={14} /> : <X size={14} />}
                          </button>
                        ))}
                      </div>
                    </div>
                    {mine?.reaction === "pass" ? <PassReasons value={mine.pass_reasons} onChange={(rs: PassReason[]) => act(repo.react(id, h.property_id, "pass", rs))} /> : null}
                    <ul className="mt-2 space-y-1 border-t border-line-2 pt-2 text-sm">
                      {d.comments.filter((c) => c.property_id === h.property_id).map((c) => <li key={c.id}><span className="font-medium text-ink">{who(c.author_id)}</span> <span className="text-ink-2">{c.body}</span></li>)}
                    </ul>
                    <CommentBox onSend={(t) => act(repo.addComment(id, h.property_id, t))} />
                    <Button size="sm" variant="ghost" className="mt-1" onClick={() => act(repo.requestTour(id, h.property_id, null, ""), "Tour requested — not booked until confirmed.")}>Request tour</Button>
                  </CardBody>
                </Card>
              );
            })}
            {!d.homes.length ? <p className="text-sm text-ink-2">No homes shared yet.</p> : null}
          </div>
        ) : null}

        {tab === "tours" ? (
          <ul className="space-y-2">
            {d.tours.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm">
                <span>{byId.get(t.property_id)?.address.line1 ?? t.property_id} · requested by {who(t.requested_by)} <Badge tone={t.status === "confirmed" ? "good" : "neutral"}>{t.status}</Badge></span>
                {agent && t.status === "requested" ? (
                  <span className="flex gap-1">
                    <Button size="sm" onClick={() => act(repo.setTourStatus(t.id, "confirmed"))}>Mark confirmed</Button>
                    <Button size="sm" variant="ghost" onClick={() => act(repo.setTourStatus(t.id, "cancelled"))}>Cancel</Button>
                  </span>
                ) : null}
              </li>
            ))}
            {!d.tours.length ? <li className="text-sm text-ink-2">No tour requests.</li> : null}
            <li className="text-xs text-muted">“Confirmed” is recorded by the agent after arranging the showing — no showing service is connected.</li>
          </ul>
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
