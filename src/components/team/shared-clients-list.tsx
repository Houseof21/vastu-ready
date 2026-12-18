"use client";

import * as React from "react";
import Link from "next/link";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { STAGE_LABEL } from "@/domain/crm";
import { listSharedClients, createSharedClient, type SharedClientRow } from "@/lib/shared-client-repo";
import { loadTeam } from "@/lib/team-repo";

/** Team (shared) clients — shown only when accounts are configured and signed in. */
export function SharedClientsList() {
  const [rows, setRows] = React.useState<SharedClientRow[] | null>(null);
  const [org, setOrg] = React.useState<string | null>(null);
  const [name, setName] = React.useState("");
  const [msg, setMsg] = React.useState<string | null>(null);
  const reload = React.useCallback(async () => {
    const r = await listSharedClients();
    if ("error" in r) return setRows(null);
    setRows(r);
    const t = await loadTeam();
    if (!("error" in t)) setOrg(t.org?.id ?? null);
  }, []);
  React.useEffect(() => {
    void (async () => {
      await Promise.resolve();
      await reload();
    })();
  }, [reload]);
  if (!rows) return null;
  return (
    <Card className="mb-6">
      <CardBody>
        <Eyebrow>Shared clients (team)</Eyebrow>
        <ul className="mt-2 divide-y divide-line-2">
          {rows.map((c) => (
            <li key={c.id} className="flex items-center justify-between py-2 text-sm">
              <Link href={`/team/clients/${c.id}`} className="font-medium text-ink hover:text-forest">{c.display_name}</Link>
              <Badge tone="neutral">{STAGE_LABEL[c.stage]}</Badge>
            </li>
          ))}
          {!rows.length ? <li className="py-2 text-sm text-ink-2">No shared clients yet.</li> : null}
        </ul>
        {org ? (
          <div className="mt-3 flex gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Client name" aria-label="New shared client name" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm" />
            <Button size="sm" disabled={!name.trim()} onClick={async () => { const r = await createSharedClient(org, name.trim()); setMsg(r.error ?? null); setName(""); await reload(); }}>Add client</Button>
          </div>
        ) : <p className="mt-2 text-xs text-muted">Create a team in Settings to add shared clients.</p>}
        {msg ? <p className="mt-1 text-xs text-concern">{msg}</p> : null}
      </CardBody>
    </Card>
  );
}
