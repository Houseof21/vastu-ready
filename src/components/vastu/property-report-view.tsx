"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Container } from "@/components/ui/primitives";
import { ButtonLink } from "@/components/ui/button";
import { PropertyReport } from "./property-report";
import { PreTourPanel } from "@/components/property/pretour-panel";
import { OwnershipCostPanel } from "@/components/property/ownership-cost-panel";
import { useScoredProperty, usePreferences } from "@/lib/use-scored";
import { useHydrated } from "@/components/providers/user-state";
import { RequirementsTable } from "@/components/property/requirements-table";
import { PotentialPanel } from "@/components/property/potential-panel";

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "match", label: "Match" },
  { id: "pre-tour", label: "Floor plan & tour" },
  { id: "costs", label: "Costs" },
  { id: "potential", label: "Potential" },
];

/**
 * Client report page. Resolves the property (demo catalog or the buyer's own
 * entries) and scores it against the buyer's current preferences, so edits to
 * preferences re-rank reports live.
 */
export function PropertyReportView({ id }: { id: string }) {
  const hydrated = useHydrated();
  const scored = useScoredProperty(id);
  const prefs = usePreferences();

  return (
    <Container className="py-6">
      <Link href="/feed" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> Discover
      </Link>

      <div className="mt-4">
        {scored ? (
          <>
            <nav aria-label="Report sections" className="sticky top-16 z-20 -mx-4 mb-4 overflow-x-auto border-b border-line bg-canvas/95 px-4 backdrop-blur md:-mx-6 md:px-6 xl:-mx-8 xl:px-8">
              <ul className="flex gap-1 py-2">
                {SECTIONS.map((s) => (
                  <li key={s.id}>
                    <a href={`#${s.id}`} className="inline-flex min-h-10 items-center whitespace-nowrap rounded-sm px-3 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <div id="overview" className="scroll-mt-32">
              <PropertyReport property={scored.property} analysis={scored.analysis} prefs={prefs} />
            </div>
            <section id="match" aria-labelledby="match-h" className="mt-6 scroll-mt-32 rounded-lg border border-line bg-surface p-4 md:p-5">
              <h2 id="match-h" className="mb-3 text-lg font-semibold text-ink">How it fits</h2>
              <RequirementsTable property={scored.property} />
            </section>
            <div id="pre-tour" className="scroll-mt-32"><PreTourPanel property={scored.property} /></div>
            <div id="costs" className="scroll-mt-32"><OwnershipCostPanel property={scored.property} /></div>
            <PotentialPanel property={scored.property} />
          </>
        ) : !hydrated ? (
          <div className="py-24 text-center text-muted">Loading report…</div>
        ) : (
          <div className="rounded-lg border border-dashed border-line bg-surface p-12 text-center">
            <p className="font-display text-lg font-semibold text-ink">We couldn&apos;t find that home</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-ink-2">
              It may have been deleted, or the link is out of date.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <ButtonLink href="/feed" variant="primary" size="sm">Browse homes</ButtonLink>
              <ButtonLink href="/analyze" variant="secondary" size="sm">Analyze a home</ButtonLink>
            </div>
          </div>
        )}
      </div>
    </Container>
  );
}
