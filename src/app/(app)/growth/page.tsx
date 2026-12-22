"use client";

import * as React from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, Megaphone } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { loadTeam, type TeamInfo } from "@/lib/team-repo";
import { EmptyState, ErrorState, PageHeader, Skeleton, relativeTime } from "@/components/ui/status";
import { useNow } from "@/lib/use-matches";

type Lead = { id: string; name: string; email: string; phone: string | null; message: string | null; created_at: string; source: string };

/**
 * Growth: the agent's public page link and the leads it actually produced. Counts
 * come from real lead rows only; with accounts off, the page says so instead of
 * showing sample numbers.
 */
export default function GrowthPage() {
  const { configured, user, loading } = useAuth();
  const now = useNow();
  const [team, setTeam] = React.useState<TeamInfo | null>(null);
  const [leads, setLeads] = React.useState<Lead[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!configured || !user) return;
    (async () => {
      const t = await loadTeam();
      if ("error" in t) return setError(t.error);
      setTeam(t);
      const sb = getBrowserSupabase();
      if (!sb) return;
      const { data, error: e } = await sb.from("leads").select("id,name,email,phone,message,created_at,source").order("created_at", { ascending: false }).limit(200);
      if (e) setError(e.message);
      else setLeads((data ?? []) as Lead[]);
    })();
  }, [configured, user]);

  if (loading) return <div className="container-page py-6"><Skeleton className="h-40" /></div>;

  if (!configured || !user) {
    return (
      <div className="container-page max-w-4xl py-6">
        <PageHeader title="Growth" description="Your public agent page and the leads it brings in." />
        <EmptyState
          className="mt-6"
          icon={<Megaphone size={20} />}
          title={configured ? "Sign in to see your leads" : "Needs accounts to be switched on"}
          body={configured ? "Leads are tied to your account." : "Public agent pages and lead capture use Supabase accounts. A fictional preview is at /a/demo."}
          action={
            <Link href={configured ? "/sign-in?next=/growth" : "/a/demo"} className="inline-flex min-h-11 items-center rounded-sm bg-action px-4 text-sm font-semibold text-on-action">
              {configured ? "Sign in" : "View the demo page"}
            </Link>
          }
        />
      </div>
    );
  }

  const url = team?.page ? `${window.location.origin}/a/${team.page.slug}` : null;
  const since30 = (leads ?? []).filter((l) => now - Date.parse(l.created_at) < 30 * 86_400_000).length;
  const since7 = (leads ?? []).filter((l) => now - Date.parse(l.created_at) < 7 * 86_400_000).length;

  return (
    <div className="container-page max-w-4xl py-6">
      <PageHeader title="Growth" description="Your public agent page and the leads it brings in." />
      {error ? <div className="mt-4"><ErrorState body={error} /></div> : null}
      <section aria-labelledby="page-h" className="mt-6 rounded-lg border border-line bg-surface p-4 md:p-5">
        <h2 id="page-h" className="text-base font-semibold text-ink">Your public page</h2>
        {team?.page ? (
          <>
            <p className="mt-1 text-sm text-ink-2">{team.page.enabled ? "Live — anyone with the link can see it." : "Turned off — visitors see nothing until you enable it in Settings."}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <code className="min-w-0 max-w-full truncate rounded-sm bg-surface-2 px-3 py-2 text-sm text-ink">{url}</code>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url!);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  } catch {
                    /* clipboard blocked */
                  }
                }}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-sm border border-line-strong px-3 text-sm font-medium text-ink hover:bg-surface-2"
              >
                {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />} {copied ? "Copied" : "Copy link"}
              </button>
              <a href={url!} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-sm px-2 text-sm font-medium text-action hover:underline">
                Open <ExternalLink size={14} aria-hidden />
              </a>
            </div>
          </>
        ) : (
          <p className="mt-1 text-sm text-ink-2">
            You haven&apos;t set up a public page yet. <Link href="/settings" className="font-medium text-action underline">Create it in Settings → Team</Link>.
          </p>
        )}
      </section>

      <section aria-labelledby="leads-h" className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="leads-h" className="text-base font-semibold text-ink">Leads</h2>
          {leads ? <p className="text-sm text-ink-2">{since7} in the last 7 days · {since30} in the last 30 days · {leads.length} total</p> : null}
        </div>
        {leads === null ? (
          <Skeleton className="mt-3 h-24" />
        ) : leads.length === 0 ? (
          <EmptyState className="mt-3" title="No leads yet" body="Leads appear here when someone submits the form on your public page with consent to be contacted." />
        ) : (
          <ul className="mt-3 divide-y divide-line-2 rounded-lg border border-line bg-surface">
            {leads.map((l) => (
              <li key={l.id} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold text-ink">{l.name}</span>
                  <span className="text-xs text-muted">{relativeTime(Date.parse(l.created_at), now)}</span>
                </div>
                <p className="text-ink-2">
                  <a href={`mailto:${l.email}`} className="text-action hover:underline">{l.email}</a>
                  {l.phone ? ` · ${l.phone}` : ""}
                </p>
                {l.message ? <p className="mt-1 text-ink">{l.message}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
