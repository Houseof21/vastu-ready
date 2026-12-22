import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadAgentPage } from "@/lib/agent-page-server";
import { LeadForm } from "@/components/agent-page/lead-form";

export const dynamic = "force-dynamic";

const loadPage = loadAgentPage;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const r = await loadPage(slug);
  return { title: r ? `${r.page.display_name} · Find your home` : "Agent not found", robots: r?.demo ? { index: false } : undefined };
}

/** Public, branded agent page with a consented lead form. */
export default async function AgentPublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await loadPage(slug);
  if (!r) notFound();
  const { page, demo } = r;
  return (
    <main className="min-h-dvh bg-canvas">
      <div className="mx-auto max-w-2xl px-5 py-12">
        {demo ? <p className="mb-6 rounded-lg border border-line bg-gold-soft px-4 py-2 text-sm text-ink-2">Demo page — fictional agent. Submissions are not sent.</p> : null}
        <p className="text-sm font-medium uppercase tracking-wider text-forest">{page.brokerage ?? "Independent agent"}</p>
        <h1 className="mt-1 font-display text-4xl font-semibold text-ink">{page.display_name}</h1>
        {page.bio ? <p className="mt-3 text-ink-2">{page.bio}</p> : null}
        <div className="mt-8 rounded-xl border border-line bg-surface p-6">
          <h2 className="font-display text-xl font-semibold text-ink">Tell me what you&apos;re looking for</h2>
          <p className="mt-1 text-sm text-ink-2">
            Share a few details and I&apos;ll follow up with homes that fit — including floor-plan needs
            {page.show_vastu ? " and, if you like, Vastu-friendly facing" : ""}.
          </p>
          <LeadForm slug={page.slug} demo={demo} />
        </div>
        <p className="mt-6 text-xs text-muted">Powered by Vastu Ready. Your details go only to this agent.</p>
      </div>
    </main>
  );
}
