"use client";

import * as React from "react";
import Link from "next/link";
import { Save } from "lucide-react";
import { Eyebrow } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { CriteriaBuilder } from "@/components/search/criteria-builder";
import { MatchResults } from "@/components/search/match-results";
import { WhatIfPanel } from "@/components/search/what-if-panel";
import { SavedSearchForm } from "@/components/search/saved-search-form";
import { FictionalBanner, RealListingBanner } from "@/components/vastu/disclosure-banner";
import { useCatalog } from "@/components/providers/catalog";
import { useAllProperties } from "@/lib/use-scored";
import { useMatches } from "@/lib/use-matches";
import { emptyCriteria, sanitizeCriteria, type SearchCriteria } from "@/domain/criteria";

const DRAFT_KEY = "vastu-ready:search-draft:v2";

function loadDraft(): SearchCriteria {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    return raw ? sanitizeCriteria(JSON.parse(raw)) : emptyCriteria();
  } catch {
    return emptyCriteria();
  }
}

/**
 * Dream Home Search — quick text or guided criteria on the left, evidence-bucketed
 * results on the right. The draft persists locally; "Save" turns it into a saved
 * search (client profile) that drives alerts and reverse matching.
 */
export function DreamHomeSearch() {
  const { live, catalog } = useCatalog();
  const props = useAllProperties();
  const [criteria, setCriteria] = React.useState<SearchCriteria>(emptyCriteria);
  const [saving, setSaving] = React.useState(false);
  const loaded = React.useRef(false);

  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    const d = loadDraft();
    // Defer so this isn't a synchronous setState inside the effect body.
    queueMicrotask(() => setCriteria(d));
  }, []);
  React.useEffect(() => {
    if (!loaded.current) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(criteria));
    } catch {
      /* storage unavailable */
    }
  }, [criteria]);

  const buckets = useMatches(criteria, props);
  const demoOnly = !live && catalog.every((p) => p.isDemo);

  if (saving) {
    return (
      <div>
        <Eyebrow>Save search</Eyebrow>
        <h1 className="mb-5 mt-1 font-display text-2xl font-semibold text-ink">Save as a search profile</h1>
        <SavedSearchForm initialCriteria={criteria} />
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Eyebrow>Discover</Eyebrow>
          <h1 className="font-display text-3xl font-semibold text-ink">Dream Home Search</h1>
          <p className="mt-1 max-w-2xl text-ink-2">
            Say what matters — floors, layout, features, location, and optional Vastu. We separate homes that are
            confirmed to fit from homes that still need a detail verified.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/new-construction" className="text-sm font-medium text-forest hover:underline">New construction →</Link>
          <Button onClick={() => setSaving(true)}><Save size={14} /> Save search</Button>
        </div>
      </div>
      {demoOnly ? <FictionalBanner className="mt-5" /> : live ? <RealListingBanner className="mt-5" /> : null}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <CriteriaBuilder
          value={criteria}
          onChange={setCriteria}
          resultCount={{ confirmed: buckets.confirmed.length, potential: buckets.potential.length }}
        />
        <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <MatchResults buckets={buckets} />
          <WhatIfPanel criteria={criteria} props={props} onApply={setCriteria} applyLabel="Apply to this search" />
        </div>
      </div>
    </div>
  );
}
