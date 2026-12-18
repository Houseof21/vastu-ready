import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { LeadForm } from "@/components/agent-page/lead-form";

export const dynamic = "force-dynamic";

type Page = { slug: string; display_name: string; brokerage: string | null; bio: string | null; show_vastu: boolean; enabled: boolean };

async function loadPage(slug: string): Promise<{ page: Page; demo: boolean } | null> {
  const admin = getAdminSupabase();
  if (admin) {
    const { data } = await admin.from("agent_pages").select("slug,display_name,brokerage,bio,show_vastu,enabled").eq("slug", slug).maybeSingle();
    const p = data as Page | null;
    return p?.enabled ? { page: p, demo: false } : null;
  }
  // No backend configured: only the clearly fictional demo page exists.
  if (slug === "demo")
    return {
      demo: true,
      page: { slug: "demo", display_name: "Jordan Example (fictional agent)", brokerage: "Example Realty — demo", bio: "This is a sample agent page. Nothing submitted here is sent anywhere.", show_vastu: true, enabled: true },
    };
  return null;
}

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
