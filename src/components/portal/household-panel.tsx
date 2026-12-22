"use client";

import * as React from "react";
import { Users, AlertTriangle, Plus, Trash2, CheckCircle2 } from "lucide-react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { CriteriaBuilder } from "@/components/search/criteria-builder";
import { detectHouseholdConflicts, proposeAgreed, type Household, type HouseholdMember } from "@/domain/household";
import { activeRules, describeRule, emptyCriteria } from "@/domain/criteria";
import type { Workspace, WorkspaceActor } from "@/domain/workspace";

/**
 * Household profiles: each co-buyer's own preferences, detected conflicts, and an
 * agreed shared profile that must be explicitly approved. Members can keep their
 * individual preferences private from the agent (summary only).
 *
 * NOTE: in this build all data lives in the signed-in user's own state; real
 * per-member privacy across accounts needs the multi-user tables (Phase 3).
 */
const nowMs = () => Date.now();

export function HouseholdPanel({ ws, actor, update }: { ws: Workspace; actor: WorkspaceActor; update: (m: (w: Workspace) => Workspace) => void }) {
  const { savedSearches, upsertSavedSearch } = useUserState();
  const hh: Household = ws.household ?? { members: [], agreed: null, agreedAt: null };
  const [editing, setEditing] = React.useState<string | null>(null);
  const [newName, setNewName] = React.useState("");
  const conflicts = detectHouseholdConflicts(hh.members);
  const proposal = hh.members.length >= 2 ? proposeAgreed(hh.members) : null;

  const set = (next: Household) => update((w) => ({ ...w, household: next }));
  const setMember = (m: HouseholdMember) => set({ ...hh, members: hh.members.map((x) => (x.id === m.id ? m : x)) });

  function approve() {
    if (!proposal || proposal.unresolved.length) return;
    set({ ...hh, agreed: proposal.criteria, agreedAt: nowMs() });
    // The linked saved search becomes the agreed profile (drives matching/alerts).
    const s = savedSearches.find((x) => x.workspaceId === ws.id);
    if (s) upsertSavedSearch({ ...s, criteria: proposal.criteria, updatedBy: actor === "realtor" ? "agent" : "buyer", updatedAt: nowMs() });
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardBody>
          <Eyebrow className="flex items-center gap-1.5"><Users size={13} /> Household members</Eyebrow>
          <p className="mt-1 text-xs text-muted">Each person sets their own must-haves and nice-to-haves. Only property needs — nothing personal is asked.</p>
          <ul className="mt-3 space-y-3">
            {hh.members.map((m) => {
              const hidden = actor === "realtor" && !m.shareWithAgent;
              return (
                <li key={m.id} className="rounded-lg border border-line p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-ink">{m.name}</p>
                    <div className="flex items-center gap-2">
                      {actor === "client" ? (
                        <label className="flex items-center gap-1 text-xs text-ink-2">
                          <input type="checkbox" checked={m.shareWithAgent} onChange={(e) => setMember({ ...m, shareWithAgent: e.target.checked })} />
                          Share details with agent
                        </label>
                      ) : null}
                      {!hidden ? <Button size="sm" variant="ghost" onClick={() => setEditing((e) => (e === m.id ? null : m.id))}>{editing === m.id ? "Done" : "Edit"}</Button> : null}
                      {actor === "client" ? (
                        <button aria-label={`Remove ${m.name}`} onClick={() => set({ ...hh, members: hh.members.filter((x) => x.id !== m.id), agreed: null, agreedAt: null })} className="text-ink-2 hover:text-concern"><Trash2 size={14} /></button>
                      ) : null}
                    </div>
                  </div>
                  {hidden ? (
                    <p className="mt-1 text-xs text-muted">Private — {activeRules(m.criteria).length} preference(s) set. Only the agreed household profile is shared.</p>
                  ) : editing === m.id ? (
                    <div className="mt-3"><CriteriaBuilder value={m.criteria} onChange={(c) => setMember({ ...m, criteria: c })} /></div>
                  ) : (
                    <p className="mt-1 text-xs text-ink-2">{activeRules(m.criteria).map(describeRule).join(" · ") || "No preferences yet."}</p>
                  )}
                </li>
              );
            })}
          </ul>
          {actor === "client" || hh.members.length === 0 ? (
            <div className="mt-3 flex gap-2">
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name (e.g. Priya)" aria-label="New member name" className="h-11 min-w-0 flex-1 rounded-sm border border-line-strong/60 bg-surface px-3 text-sm md:h-9" />
              <Button
                size="sm"
                variant="secondary"
                disabled={!newName.trim()}
                onClick={() => {
                  set({ ...hh, members: [...hh.members, { id: `hm-${Date.now().toString(36)}`, name: newName.trim().slice(0, 60), criteria: emptyCriteria(), shareWithAgent: true }], agreed: null, agreedAt: null });
                  setNewName("");
                }}
              >
                <Plus size={13} /> Add member
              </Button>
            </div>
          ) : null}
        </CardBody>
      </Card>

      {hh.members.length >= 2 ? (
        <Card>
          <CardBody>
            <Eyebrow>Shared requirements</Eyebrow>
            {conflicts.length ? (
              <ul className="mt-2 space-y-1">
                {conflicts.map((c, i) => (
                  <li key={i} className="flex items-start gap-1.5 text-sm text-concern"><AlertTriangle size={14} className="mt-0.5" /> {c.message} Decide together, then update one profile.</li>
                ))}
              </ul>
            ) : null}
            {proposal ? (
              <>
                <p className="mt-2 text-sm text-ink-2">Proposed (strictest of each person&apos;s must-haves, plus everyone&apos;s nice-to-haves):</p>
                <ul className="mt-1 flex flex-wrap gap-1.5">
                  {activeRules(proposal.criteria).map((r) => <li key={r.id}><Badge tone={r.mode === "required" ? "forest" : "neutral"}>{describeRule(r)}</Badge></li>)}
                </ul>
                <div className="mt-3 flex items-center gap-2">
                  <Button size="sm" onClick={approve} disabled={proposal.unresolved.length > 0}>Approve as shared requirements</Button>
                  {hh.agreed ? <span className="inline-flex items-center gap-1 text-xs text-forest"><CheckCircle2 size={13} /> Approved {new Date(hh.agreedAt!).toLocaleDateString()}</span> : <span className="text-xs text-muted">Not yet approved — homes can&apos;t be a joint confirmed match until then.</span>}
                </div>
              </>
            ) : null}
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}

