"use client";

import { priceShort } from "@/domain/money";
import * as React from "react";
import Link from "next/link";
import { ChevronDown, Grid2x2, List, Save, SlidersHorizontal, X, GitCompare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, EvidenceIndicator, MatchSummary, PageHeader } from "@/components/ui/status";
import { CriteriaBuilder } from "@/components/search/criteria-builder";
import { WhatIfPanel } from "@/components/search/what-if-panel";
import { SavedSearchForm } from "@/components/search/saved-search-form";
import { FictionalBanner, RealListingBanner } from "@/components/vastu/disclosure-banner";
import { PropertyImage } from "@/components/vastu/property-image";
import { SaveButton, CompareButton } from "@/components/vastu/actions";
import { AddToWorkspaceButton } from "@/components/workspace/add-to-workspace";
import { useCatalog } from "@/components/providers/catalog";
import { useHydrated, useUserState, COMPARE_LIMIT } from "@/components/providers/user-state";
import { useAllProperties } from "@/lib/use-scored";
import { useMatches, type Matched } from "@/lib/use-matches";
import { useEvidenceFn } from "@/lib/use-evidence";
import { activeRules, criteriaOf, describeRule, emptyCriteria, ruleId, sanitizeCriteria, type CriterionRule, type SearchCriteria } from "@/domain/criteria";
import type { FieldKey } from "@/domain/evidence";
import { CARDINALS } from "@/domain/types";
import { formatUsd } from "@/lib/format";
import { cn } from "@/lib/cn";

const DRAFT_KEY = "vastu-ready:search-draft:v2";
const PRICE_STEPS = [400_000, 500_000, 600_000, 700_000, 800_000, 900_000, 1_000_000, 1_250_000, 1_500_000, 2_000_000];
const HOME_TYPES = [
  { value: "single_family", label: "Single family" },
  { value: "townhouse", label: "Townhouse" },
  { value: "condo", label: "Condo" },
];

type Sort = "fit" | "price_low" | "price_high";
type View = "grid" | "list";

function loadDraft(): SearchCriteria {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    return raw ? sanitizeCriteria(JSON.parse(raw)) : emptyCriteria();
  } catch {
    return emptyCriteria();
  }
}

function ruleFor(c: SearchCriteria, field: FieldKey): CriterionRule | undefined {
  return c.rules.find((r) => r.field === field && r.mode === "required");
}

/** Quick filters write ordinary required rules, so they stay editable in "All filters". */
function setRequired(c: SearchCriteria, field: FieldKey, test: CriterionRule["test"] | null): SearchCriteria {
  const others = c.rules.filter((r) => !(r.field === field && r.mode === "required"));
  return { ...c, rules: test ? [...others, { id: ruleId(field), field, mode: "required", test }] : others };
}

function QuickSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  const active = value !== "";
  return (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "h-11 appearance-none rounded-pill border pl-3.5 pr-8 text-sm font-medium md:h-10",
          active ? "border-action bg-selected text-selected-text" : "border-line-strong bg-surface text-ink",
        )}
      >
        <option value="">{label}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown size={15} aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-2" />
    </label>
  );
}

function DiscoverCard({ m, showFit, vastu, view }: { m: Matched; showFit: boolean; vastu: boolean; view: View }) {
  const p = m.property;
  const evidenceFn = useEvidenceFn();
  const facing = vastu ? evidenceFn(p).facing : undefined;
  return (
    <article className={cn("overflow-hidden rounded-lg border border-line bg-surface", view === "list" && "sm:flex")}>
      <Link href={`/property/${p.id}`} className={cn("block bg-surface-2", view === "list" ? "aspect-[16/10] sm:aspect-auto sm:w-64 sm:shrink-0" : "aspect-[16/10]")} tabIndex={-1} aria-hidden>
        <PropertyImage imageKey={p.heroImage || p.id} url={/^https?:\/\//.test(p.heroImage) ? p.heroImage : undefined} alt="" rounded="rounded-none" />
      </Link>
      <div className="min-w-0 flex-1 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <p className="tabular-nums text-lg font-semibold text-ink">{priceShort(p)}</p>
          {p.isDemo ? <span className="text-xs text-muted">Fictional sample</span> : null}
        </div>
        <h3 className="truncate text-sm font-medium text-ink">
          <Link href={`/property/${p.id}`} className="hover:text-action">
            {p.address.line1}
          </Link>
        </h3>
        <p className="truncate text-xs text-ink-2">
          {p.address.city}, {p.address.state} · {p.beds} bd · {p.baths} ba · {p.sqft.toLocaleString("en-US")} sqft
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {showFit ? <MatchSummary match={m.match} max={2} /> : <span className="text-xs text-muted">Add a requirement to see fit</span>}
          {facing ? <EvidenceIndicator state={facing.state} subject={facing.value ? `Facing ${String(facing.value)}` : "Facing"} /> : null}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <SaveButton propertyId={p.id} />
          <CompareButton propertyId={p.id} />
          <AddToWorkspaceButton propertyId={p.id} />
        </div>
      </div>
    </article>
  );
}

function ResultSection({ title, hint, items, showFit, vastu, view }: { title: string; hint?: string; items: Matched[]; showFit: boolean; vastu: boolean; view: View }) {
  if (!items.length) return null;
  return (
    <section aria-label={title} className="mt-6">
      <h2 className="text-base font-semibold text-ink">
        {title} <span className="text-sm font-normal text-muted">({items.length})</span>
      </h2>
      {hint ? <p className="text-xs text-ink-2">{hint}</p> : null}
      <ul className={cn("mt-3 grid gap-4", view === "grid" ? "sm:grid-cols-2 2xl:grid-cols-3" : "grid-cols-1")}>
        {items.map((m) => (
          <li key={m.id} className="min-w-0">
            <DiscoverCard m={m} showFit={showFit} vastu={vastu} view={view} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function CompareTray() {
  const { compare, toggleCompare, clearCompare } = useUserState();
  const props = useAllProperties();
  if (compare.length < 2) return null;
  return (
    <div role="region" aria-label="Compare tray" className="fixed inset-x-3 bottom-20 z-40 mx-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-lg border border-line bg-elevated px-3 py-2 shadow-lg md:bottom-4">
      <span className="text-sm font-medium text-ink">
        {compare.length} of {COMPARE_LIMIT} selected
      </span>
      <ul className="flex min-w-0 flex-1 flex-wrap gap-1">
        {compare.map((id) => (
          <li key={id}>
            <button type="button" onClick={() => toggleCompare(id)} className="inline-flex min-h-9 items-center gap-1 rounded-pill border border-line px-2.5 text-xs text-ink-2 hover:text-ink">
              {props.find((p) => p.id === id)?.address.line1 ?? id} <X size={12} aria-label="Remove" />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={clearCompare} className="min-h-9 px-2 text-xs text-ink-2 hover:text-ink">
        Clear
      </button>
      <Link href="/compare" className="inline-flex min-h-10 items-center gap-1.5 rounded-sm bg-action px-3 text-sm font-semibold text-on-action">
        <GitCompare size={15} aria-hidden /> Compare
      </Link>
    </div>
  );
}

/**
 * Discover (design spec §5): quick filters on top, the full requirement builder in a
 * drawer, and results split by evidence — confirmed matches, homes that need a fact
 * verified, and near misses shown apart. Hard requirements are never relaxed for you.
 * No map is shown: there's no authorized map provider configured.
 */
export function Discover() {
  const { live, catalog } = useCatalog();
  const props = useAllProperties();
  const { role, workspaces, activeWorkspaceId, savedSearches } = useUserState();
  const [criteria, setCriteria] = React.useState<SearchCriteria>(emptyCriteria);
  const [drawer, setDrawer] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [sort, setSort] = React.useState<Sort>("fit");
  const [view, setView] = React.useState<View>("grid");
  const loaded = React.useRef(false);

  const hydrated = useHydrated();
  const [startedFrom, setStartedFrom] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (loaded.current || !hydrated) return;
    loaded.current = true;
    let d = loadDraft();
    // A buyer with no filters yet starts from their saved search (e.g. from the
    // interview). Edits here are a one-off refinement and never change that profile.
    if (!d.rules.length && role !== "realtor") {
      const own = [...savedSearches].filter((x) => criteriaOf(x).rules.length).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
      if (own) {
        d = criteriaOf(own);
        queueMicrotask(() => setStartedFrom(own.name));
      }
    }
    queueMicrotask(() => setCriteria(d));
  }, [hydrated, role, savedSearches]);
  React.useEffect(() => {
    if (!loaded.current) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(criteria));
    } catch {
      /* storage unavailable */
    }
  }, [criteria]);

  const buckets = useMatches(criteria, props);
  const rules = activeRules(criteria);
  const hasRules = rules.length > 0;
  const demoOnly = !live && catalog.every((p) => p.isDemo);
  const cities = [...new Set(props.map((p) => p.address.city))].sort();
  const activeClient = role === "realtor" ? workspaces.find((w) => w.id === activeWorkspaceId) : undefined;
  const clientSearch = activeClient ? savedSearches.find((s) => s.workspaceId === activeClient.id) : undefined;

  const sortList = (l: Matched[]) =>
    sort === "fit" ? l : [...l].sort((a, b) => (sort === "price_low" ? a.property.price - b.property.price : b.property.price - a.property.price));

  const cityRule = ruleFor(criteria, "city");
  const priceRule = ruleFor(criteria, "price");
  const bedsRule = ruleFor(criteria, "beds");
  const bathsRule = ruleFor(criteria, "baths");
  const typeRule = ruleFor(criteria, "homeType");
  const facingRule = criteria.rules.find((r) => r.field === "facing");
  const oneOf = (r?: CriterionRule) => (r?.test.kind === "oneOf" && r.test.values.length === 1 ? r.test.values[0] : "");
  const rangeMin = (r?: CriterionRule) => (r?.test.kind === "range" && r.test.min != null ? String(r.test.min) : "");
  const rangeMax = (r?: CriterionRule) => (r?.test.kind === "range" && r.test.max != null ? String(r.test.max) : "");
  const total = buckets.confirmed.length + buckets.potential.length;

  return (
    <div className="pb-24">
      <PageHeader
        title="Discover"
        description={
          activeClient ? (
            <>
              Searching for <span className="font-medium text-ink">{activeClient.clientName}</span>.{" "}
              {clientSearch ? (
                <button type="button" className="font-medium text-action underline-offset-2 hover:underline" onClick={() => setCriteria(criteriaOf(clientSearch))}>
                  Load their saved requirements
                </button>
              ) : (
                "No saved requirements linked to this client yet."
              )}
            </>
          ) : (
            "Set what matters. Homes that are confirmed to fit are kept apart from homes that still need a detail verified."
          )
        }
        actions={
          <>
            <Link href="/new-construction" className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-action hover:underline md:min-h-9">
              New construction
            </Link>
            <Button variant="secondary" size="sm" onClick={() => setSaving(true)} disabled={!hasRules}>
              <Save size={16} aria-hidden /> Save search
            </Button>
          </>
        }
      />
      {demoOnly ? <FictionalBanner className="mt-4" /> : live ? <RealListingBanner className="mt-4" /> : null}

      {/* Quick filters */}
      <div className="mt-5 flex flex-wrap items-center gap-2" role="group" aria-label="Quick filters">
        <QuickSelect label="Area" value={oneOf(cityRule)} onChange={(v) => setCriteria((c) => setRequired(c, "city", v ? { kind: "oneOf", values: [v] } : null))} options={cities.map((c) => ({ value: c, label: c }))} />
        <QuickSelect
          label="Max price"
          value={rangeMax(priceRule)}
          onChange={(v) => setCriteria((c) => setRequired(c, "price", v ? { kind: "range", min: null, max: Number(v) } : null))}
          options={PRICE_STEPS.map((n) => ({ value: String(n), label: `Up to ${formatUsd(n, { compact: true })}` }))}
        />
        <QuickSelect label="Beds" value={rangeMin(bedsRule)} onChange={(v) => setCriteria((c) => setRequired(c, "beds", v ? { kind: "range", min: Number(v), max: null } : null))} options={[2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: `${n}+ beds` }))} />
        <QuickSelect label="Baths" value={rangeMin(bathsRule)} onChange={(v) => setCriteria((c) => setRequired(c, "baths", v ? { kind: "range", min: Number(v), max: null } : null))} options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: `${n}+ baths` }))} />
        <QuickSelect label="Home type" value={oneOf(typeRule)} onChange={(v) => setCriteria((c) => setRequired(c, "homeType", v ? { kind: "oneOf", values: [v] } : null))} options={HOME_TYPES} />
        {criteria.vastuEnabled ? (
          <QuickSelect label="Facing" value={oneOf(facingRule)} onChange={(v) => setCriteria((c) => setRequired(c, "facing", v ? { kind: "oneOf", values: [v] } : null))} options={CARDINALS.map((d) => ({ value: d, label: `${d}-facing` }))} />
        ) : null}
        <button
          type="button"
          onClick={() => setDrawer(true)}
          className="inline-flex h-11 items-center gap-1.5 rounded-pill border border-line-strong bg-surface px-3.5 text-sm font-medium text-ink hover:bg-surface-2 md:h-10"
        >
          <SlidersHorizontal size={16} aria-hidden /> All filters
          {rules.length ? <span className="rounded-pill bg-action px-1.5 text-xs font-semibold text-on-action">{rules.length}</span> : null}
        </button>
      </div>

      {/* Editable summary */}
      {rules.length ? (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Active requirements">
          {rules.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => setCriteria((c) => ({ ...c, rules: c.rules.filter((x) => x.id !== r.id) }))}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-pill border border-line bg-surface-2 px-3 text-xs text-ink hover:border-line-strong"
                aria-label={`Remove: ${describeRule(r)}`}
              >
                {describeRule(r)} <X size={13} aria-hidden />
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => setCriteria((c) => ({ ...c, rules: [] }))} className="min-h-9 px-2 text-xs font-medium text-ink-2 hover:text-ink">
              Clear all
            </button>
          </li>
        </ul>
      ) : null}

      {startedFrom ? (
        <p className="mt-4 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink-2" role="status">
          Started from your saved search <span className="font-medium text-ink">“{startedFrom}”</span>. Changing filters here won&apos;t change it.
        </p>
      ) : null}

      {/* Toolbar */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-line-2 pb-3">
        <p className="text-sm text-ink-2" aria-live="polite">
          {hasRules ? (
            <>
              <span className="font-semibold text-ink">{buckets.confirmed.length}</span> confirmed · <span className="font-semibold text-ink">{buckets.potential.length}</span> need verification
              {buckets.nearMiss.length ? ` · ${buckets.nearMiss.length} near misses` : ""}
            </>
          ) : (
            <>{props.length} homes</>
          )}
        </p>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-ink-2">
            Sort
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-10 rounded-sm border border-line-strong bg-surface px-2 text-sm text-ink">
              <option value="fit">Best fit</option>
              <option value="price_low">Price: low to high</option>
              <option value="price_high">Price: high to low</option>
            </select>
          </label>
          <div role="radiogroup" aria-label="Layout" className="inline-flex rounded-sm border border-line bg-surface-2 p-0.5">
            {(
              [
                ["grid", Grid2x2, "Grid"],
                ["list", List, "List"],
              ] as const
            ).map(([k, Icon, label]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={view === k}
                aria-label={label}
                onClick={() => setView(k)}
                className={cn("grid h-9 w-10 place-items-center rounded-[6px]", view === k ? "bg-surface text-ink shadow-xs" : "text-ink-2")}
              >
                <Icon size={17} aria-hidden />
              </button>
            ))}
          </div>
        </div>
      </div>

      {hasRules ? (
        <>
          <ResultSection title="Confirmed matches" hint="Every requirement is backed by confirmed or reported details." items={sortList(buckets.confirmed)} showFit vastu={criteria.vastuEnabled} view={view} />
          <ResultSection title="Needs verification" hint="Nothing rules these out, but at least one requirement is still unknown." items={sortList(buckets.potential)} showFit vastu={criteria.vastuEnabled} view={view} />
          {total === 0 ? (
            <div className="mt-6 space-y-4">
              <EmptyState title="No homes meet every requirement" body="Remove a chip above, or see which single change would bring homes back." />
              <WhatIfPanel criteria={criteria} props={props} onApply={setCriteria} applyLabel="Apply this change" />
            </div>
          ) : null}
          {buckets.nearMiss.length ? (
            <details className="mt-8">
              <summary className="cursor-pointer select-none text-sm font-semibold text-ink">Near misses ({buckets.nearMiss.length}) — fail exactly one requirement</summary>
              <ResultSection title="Near misses" items={sortList(buckets.nearMiss)} showFit vastu={criteria.vastuEnabled} view={view} />
            </details>
          ) : null}
        </>
      ) : (
        <ResultSection title="All homes" items={sortList([...buckets.confirmed, ...buckets.potential, ...buckets.excluded])} showFit={false} vastu={false} view={view} />
      )}

      <Dialog open={drawer} onClose={() => setDrawer(false)} title="All filters" description="Required, preferred or avoid — set only what matters." variant="drawer" footer={
        <>
          <Button variant="secondary" size="sm" onClick={() => setCriteria((c) => ({ ...c, rules: [] }))}>
            Reset
          </Button>
          <Button size="sm" onClick={() => setDrawer(false)}>
            Show {hasRules ? total : props.length} homes
          </Button>
        </>
      }>
        <CriteriaBuilder value={criteria} onChange={setCriteria} resultCount={{ confirmed: buckets.confirmed.length, potential: buckets.potential.length }} />
      </Dialog>

      <Dialog open={saving} onClose={() => setSaving(false)} title="Save search" description="Saved searches drive matches and optional alerts." variant="sheet">
        {saving ? <SavedSearchForm initialCriteria={criteria} onSaved={() => setSaving(false)} /> : null}
      </Dialog>

      <CompareTray />
    </div>
  );
}
