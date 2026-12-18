"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Pencil } from "lucide-react";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import { Container, Eyebrow } from "@/components/ui/primitives";
import { ButtonLink } from "@/components/ui/button";
import { SavedSearchForm } from "@/components/search/saved-search-form";
import { MatchResults } from "@/components/search/match-results";
import { WhatIfPanel } from "@/components/search/what-if-panel";
import { useUserState, useHydrated } from "@/components/providers/user-state";
import { useAllProperties } from "@/lib/use-scored";
import { useMatches } from "@/lib/use-matches";
import { criteriaOf, describeCriteria } from "@/domain/criteria";

export default function SearchDetailPage() {
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const editing = search.get("edit") === "1";
  const hydrated = useHydrated();
  const { savedSearches } = useUserState();
  const props = useAllProperties();

  const s = savedSearches.find((x) => x.id === params.id);
  const criteria = React.useMemo(() => (s ? criteriaOf(s) : null), [s]);
  const buckets = useMatches(criteria ?? { schemaVersion: 2, vastuEnabled: false, rules: [], activityWindowHours: null }, props);

  if (!s || !criteria) {
    return (
      <Container className="py-10">
        {!hydrated ? (
          <p className="text-muted">Loading…</p>
        ) : (
          <div>
            <p className="font-display text-lg font-semibold text-ink">Search not found</p>
            <ButtonLink href="/searches" variant="secondary" size="sm" className="mt-3">Back to searches</ButtonLink>
          </div>
        )}
      </Container>
    );
  }

  if (editing) {
    return (
      <Container className="py-6">
        <Link href={`/searches/${s.id}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-forest"><ArrowLeft size={15} /> Back to matches</Link>
        <div className="mt-4">
          <Eyebrow>Edit search</Eyebrow>
          <h1 className="mb-5 mt-1 font-display text-2xl font-semibold text-ink">{s.name}</h1>
          <SavedSearchForm existing={s} onSaved={() => router.push(`/searches/${s.id}`)} />
        </div>
      </Container>
    );
  }

  return (
    <Container className="py-6">
      <Link href="/searches" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-forest"><ArrowLeft size={15} /> Searches</Link>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">{s.name}</h1>
          <p className="mt-1 text-sm text-ink-2">{describeCriteria(criteria, 8)}</p>
        </div>
        <ButtonLink href={`/searches/${s.id}?edit=1`} variant="secondary" size="sm"><Pencil size={13} /> Edit criteria</ButtonLink>
      </div>
      <div className="mt-6">
        <MatchResults
          buckets={buckets}
          emptyHint="No homes in this group right now. New listings are checked against this search as inventory updates."
        />
      </div>
      <div className="mt-6">
        {/* Read-only here: changing a client's hard requirements is an explicit edit. */}
        <WhatIfPanel criteria={criteria} props={props} />
      </div>
    </Container>
  );
}
