"use client";

import * as React from "react";
import Link from "next/link";
import { Users, Link2, Globe } from "lucide-react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { loadTeam, createTeam, createOrgInvite, saveAgentPage, runTeamMigration, type TeamInfo } from "@/lib/team-repo";
import { planTeamMigration } from "@/domain/team-migration";

/**
 * Settings → Team & agent page. Works against the shared tables under RLS when
 * accounts are configured and you're signed in; otherwise explains what's needed.
 */
export function TeamSettings() {
  const { workspaces, savedSearches } = useUserState();
  const [info, setInfo] = React.useState<TeamInfo | { error: string } | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [teamName, setTeamName] = React.useState("");
  const [invite, setInvite] = React.useState<string | null>(null);
  const [page, setPage] = React.useState<NonNullable<TeamInfo["page"]>>({ slug: "", display_name: "", brokerage: "", bio: "", show_vastu: true, enabled: false });
  const reload = React.useCallback(async () => {
    const r = await loadTeam();
    setInfo(r);
    if (!("error" in r) && r.page) setPage({ ...r.page, brokerage: r.page.brokerage ?? "", bio: r.page.bio ?? "" });
  }, []);
  React.useEffect(() => {
    void (async () => {
      await Promise.resolve();
      await reload();
    })();
  }, [reload]);

  if (!info) return null;
  if ("error" in info) {
    return (
      <Card>
        <CardBody>
          <Eyebrow className="flex items-center gap-1.5"><Users size={13} /> Team &amp; agent page</Eyebrow>
          <p className="mt-1 text-sm text-ink-2">{info.error} Teams, invites, your public agent page and shared client workspaces use accounts. Preview the public page at <Link className="text-forest underline underline-offset-2" href="/a/demo">/a/demo</Link>.</p>
        </CardBody>
      </Card>
    );
  }
  const active = info.members.filter((m) => m.status === "active").length;
  const plan = planTeamMigration(workspaces, savedSearches);
  const isAdmin = info.role === "owner" || info.role === "admin";

  return (
    <div className="space-y-6">
      <Card>
        <CardBody>
          <Eyebrow className="flex items-center gap-1.5"><Users size={13} /> Team</Eyebrow>
          {!info.org ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="Team or brokerage name" aria-label="Team name" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm" />
              <Button size="sm" disabled={!teamName.trim()} onClick={async () => { setMsg(await createTeam(teamName.trim())); await reload(); }}>Create team</Button>
            </div>
          ) : (
            <>
              <p className="mt-1 text-sm text-ink">{info.org.name} <Badge tone="neutral">{info.role}</Badge></p>
              <p className="text-xs text-ink-2">Seats: {active} of {info.org.seat_limit} in use. Seats come from the Team or Brokerage plan of whoever pays for the team; change them under Plan &amp; billing.</p>
              <ul className="mt-2 text-xs text-ink-2">{info.members.map((m) => <li key={m.user_id}>{m.user_id === info.userId ? "You" : m.user_id.slice(0, 8)} · {m.role} · {m.status}</li>)}</ul>
              {isAdmin ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={async () => { const r = await createOrgInvite(info.org!.id, "agent"); setInvite(r.token ? `${location.origin}/join?token=${r.token}` : null); setMsg(r.error ?? null); }}>
                    <Link2 size={13} /> Create agent invite link
                  </Button>
                  {invite ? <code className="break-all rounded bg-surface-2 px-2 py-1 text-xs">{invite}</code> : null}
                </div>
              ) : null}
              {invite ? <p className="mt-1 text-xs text-muted">Shown once. Expires in 7 days; single use. Share it yourself — nothing is emailed.</p> : null}
              {plan.length ? (
                <div className="mt-4 rounded-lg border border-line p-3">
                  <p className="text-sm font-medium text-ink">Move {plan.length} client{plan.length > 1 ? "s" : ""} from this device into the team</p>
                  <p className="text-xs text-ink-2">Creates shared client records with their search profiles; private notes stay agent-only. Local copies are kept.</p>
                  <Button size="sm" className="mt-2" onClick={async () => { const r = await runTeamMigration(info.org!.id, plan); setMsg(`Moved ${r.done.length} of ${plan.length}.${r.errors.length ? ` Errors: ${r.errors.join("; ")}` : ""}`); }}>Move clients</Button>
                </div>
              ) : null}
            </>
          )}
          {msg ? <p className="mt-2 text-xs text-ink-2" role="status">{msg}</p> : null}
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <Eyebrow className="flex items-center gap-1.5"><Globe size={13} /> Public agent page</Eyebrow>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="text-xs text-ink-2">Link (letters, numbers, dashes)<input value={page.slug} onChange={(e) => setPage({ ...page, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40) })} className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" /></label>
            <label className="text-xs text-ink-2">Display name<input value={page.display_name} onChange={(e) => setPage({ ...page, display_name: e.target.value.slice(0, 80) })} className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" /></label>
            <label className="text-xs text-ink-2">Brokerage<input value={page.brokerage ?? ""} onChange={(e) => setPage({ ...page, brokerage: e.target.value.slice(0, 120) })} className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" /></label>
            <label className="text-xs text-ink-2 sm:col-span-2">Short bio<textarea value={page.bio ?? ""} onChange={(e) => setPage({ ...page, bio: e.target.value.slice(0, 1000) })} rows={2} className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" /></label>
          </div>
          <div className="mt-2 flex flex-wrap gap-4 text-sm text-ink-2">
            <label className="flex items-center gap-2"><input type="checkbox" checked={page.show_vastu} onChange={(e) => setPage({ ...page, show_vastu: e.target.checked })} /> Mention optional Vastu</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={page.enabled} onChange={(e) => setPage({ ...page, enabled: e.target.checked })} /> Page is public</label>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Button size="sm" disabled={page.slug.length < 3 || !page.display_name.trim()} onClick={async () => { setMsg((await saveAgentPage(info.userId, page)) ?? "Saved."); }}>Save page</Button>
            {page.enabled && page.slug ? <Link href={`/a/${page.slug}`} className="text-xs text-forest underline underline-offset-2">View /a/{page.slug}</Link> : null}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
