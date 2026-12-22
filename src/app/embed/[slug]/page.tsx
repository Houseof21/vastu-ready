import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadAgentPage } from "@/lib/agent-page-server";
import { LeadForm } from "@/components/agent-page/lead-form";
import { getPropertyProvider } from "@/providers/property";
import { formatUsd } from "@/lib/format";
import { brand } from "@/config/brand";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Home search", robots: { index: false } };

/**
 * Embeddable widget for an agent's own site (iframe). Framing is limited by the proxy
 * to the agent's allow-listed https domains. Listing results are shown only for the
 * fictional demo catalog, or for live data when the owner sets EMBED_LIVE_LISTINGS=true
 * after confirming their data licence permits public display. Otherwise it's a
 * consented "tell me what you want" form that goes to this agent only.
 */
export default async function EmbedPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params;
  const q = await searchParams;
  const r = await loadAgentPage(slug);
  if (!r) notFound();
  const provider = getPropertyProvider();
  const showListings = provider.isMock || process.env.EMBED_LIVE_LISTINGS === "true";
  let results: Awaited<ReturnType<typeof provider.list>> = [];
  const city = (q.city ?? "").slice(0, 60);
  const max = Number(q.max) || 0;
  const beds = Number(q.beds) || 0;
  const searched = city || max || beds;
  if (showListings && searched) {
    try {
      results = (await provider.list())
        .filter((p) => (!city || p.address.city.toLowerCase() === city.toLowerCase()) && (!max || p.price <= max) && (!beds || p.beds >= beds))
        .slice(0, 6);
    } catch {
      results = [];
    }
  }
  const cities = showListings ? [...new Set((await provider.list().catch(() => [])).map((p) => p.address.city))].sort() : [];

  return (
    <main className="min-h-dvh bg-surface p-4 text-ink">
      <h1 className="font-display text-xl font-semibold">Find your home with {r.page.display_name}</h1>
      {r.demo || provider.isMock ? <p className="mt-2 rounded-sm bg-review-soft px-3 py-1.5 text-xs text-review">Demo — fictional homes{r.demo ? " and agent; submissions aren't sent" : ""}.</p> : null}
      {showListings ? (
        <form method="get" className="mt-3 flex flex-wrap items-end gap-2" aria-label="Quick search">
          <label className="text-xs text-ink-2">
            City
            <select name="city" defaultValue={city} className="mt-1 block h-10 rounded-sm border border-line-strong bg-surface px-2 text-sm text-ink">
              <option value="">Any</option>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="text-xs text-ink-2">
            Max price
            <input name="max" inputMode="numeric" defaultValue={max || ""} placeholder="900000" className="mt-1 block h-10 w-32 rounded-sm border border-line-strong bg-surface px-2 text-sm text-ink" />
          </label>
          <label className="text-xs text-ink-2">
            Beds
            <select name="beds" defaultValue={beds || ""} className="mt-1 block h-10 rounded-sm border border-line-strong bg-surface px-2 text-sm text-ink">
              <option value="">Any</option>
              {[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}+</option>)}
            </select>
          </label>
          <button type="submit" className="h-10 rounded-sm bg-action px-4 text-sm font-semibold text-on-action">Search</button>
        </form>
      ) : null}
      {searched && showListings ? (
        results.length ? (
          <ul className="mt-3 divide-y divide-line-2 rounded-sm border border-line">
            {results.map((p) => (
              <li key={p.id} className="px-3 py-2 text-sm">
                <span className="font-semibold tabular-nums">{formatUsd(p.price)}</span> · {p.address.line1}, {p.address.city}
                <span className="block text-xs text-ink-2">{p.beds} bd · {p.baths} ba · {p.sqft.toLocaleString("en-US")} sqft</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-2">No homes match. Tell {r.page.display_name} what you&apos;re after below.</p>
        )
      ) : null}
      <div className="mt-5 rounded-sm border border-line p-4">
        <h2 className="text-base font-semibold">Tell me what you&apos;re looking for</h2>
        <LeadForm slug={r.page.slug} demo={r.demo} />
      </div>
      <p className="mt-3 text-xs text-muted">
        Your details go only to this agent. Powered by{" "}
        <a href={`/a/${r.page.slug}`} target="_blank" rel="noopener noreferrer" className="underline">{brand.name}</a>.
      </p>
    </main>
  );
}
