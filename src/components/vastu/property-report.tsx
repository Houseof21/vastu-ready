"use client";

import { priceDisplay } from "@/domain/money";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bed, Bath, Ruler, Trees, Car, Calendar, Home, Pencil, Trash2, AlertTriangle, Compass } from "lucide-react";
import type { Property } from "@/domain/property";
import type { PropertyAnalysis } from "@/domain/scoring";
import type { UserPreferences } from "@/domain/profile";
import { recommendationResult } from "@/ai";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { ScoreRing } from "./score-ring";
import { VerdictBadge } from "./badges";
import { VastuAssessmentSummary } from "./assessment-summary";
import { CategoryAnalysisRow } from "./category-row";
import { CompassDiagram } from "./compass-diagram";
import { CompsTable } from "./comps-table";
import { FeedbackButtons } from "./feedback-buttons";
import { SaveButton, CompareButton } from "./actions";
import { AddToWorkspaceButton } from "@/components/workspace/add-to-workspace";
import { PropertyImage } from "./property-image";
import { FictionalBanner, ManualEntryBanner, RealListingBanner, GisDerivedBanner } from "./disclosure-banner";
import { OrientationConfirm } from "@/components/orientation/orientation-confirm";
import { InteriorRoomsCard } from "@/components/orientation/interior-rooms-card";
import { useUserState } from "@/components/providers/user-state";
import { formatSqft, formatAcres, formatBaths, formatDriveTime } from "@/lib/format";
import { DEALBREAKER_LABEL } from "@/domain/profile";
import { HOME_TYPE_LABEL } from "@/domain/labels";
import { dataCoverage } from "@/domain/coverage";
import { DIRECTION_LABEL } from "@/domain/directions";
import { useHasCustomPreferences } from "@/lib/use-scored";
import { useActiveProfile } from "@/lib/active-profile";
import { useEvidenceFn } from "@/lib/use-evidence";
import { useNow } from "@/lib/use-matches";
import { evaluateMatch } from "@/domain/match";
import { MatchSummary } from "@/components/ui/status";

/**
 * Fit summary from the one active, approved profile (the buyer's saved search or the
 * focused client's saved requirements). Without one, no personal fit is computed:
 * sample or unrelated profiles never score this home for anyone.
 */
function FitSummary({ property, custom }: { property: Property; custom: boolean }) {
  const profile = useActiveProfile();
  const evidenceFn = useEvidenceFn();
  const now = useNow();
  const { role } = useUserState();
  if (profile.approved && profile.criteria.rules.length) {
    const m = evaluateMatch(profile.criteria, evidenceFn(property), { now });
    return (
      <div className="mb-3 rounded-lg border border-line bg-surface px-4 py-3">
        <p className="text-xs text-muted">Checked against {profile.source}</p>
        <MatchSummary match={m} max={3} className="mt-1" />
        <a href="#match" className="mt-1 inline-flex min-h-10 items-center text-sm font-medium text-action hover:underline">See every requirement →</a>
      </div>
    );
  }
  if (custom) {
    return (
      <p className="mb-3 text-sm text-ink-2">
        Scored against <span className="font-medium text-ink">your saved preferences</span>.{" "}
        <Link href="/preferences" className="font-medium text-action hover:underline">Edit</Link>
      </p>
    );
  }
  return (
    <div className="mb-3 rounded-lg border border-line bg-surface-2 px-4 py-3 text-sm text-ink-2">
      <p>
        <span className="font-semibold text-ink">No personal fit yet.</span>{" "}
        {role === "realtor"
          ? "Pick a client in “Client focus” to check this home against their saved requirements."
          : "Answer a few questions about the home you want and we'll show exactly how this one fits."}
      </p>
      {role === "realtor" ? null : (
        <Link href="/intake" className="mt-1 inline-flex min-h-10 items-center font-medium text-action hover:underline">
          Start (about 5 minutes) →
        </Link>
      )}
    </div>
  );
}

export function PropertyReport({
  property: p,
  analysis: a,
  prefs,
}: {
  property: Property;
  analysis: PropertyAnalysis;
  prefs: UserPreferences;
}) {
  const router = useRouter();
  const { removeProperty } = useUserState();
  const ai = recommendationResult({ property: p, analysis: a, prefs });
  // Personal scores (overall, personal fit, verdict, advisor) exist only for a profile
  // the user saved themselves; otherwise they'd describe the sample buyer, not anyone real.
  const custom = useHasCustomPreferences();
  const profile = useActiveProfile();
  // Vastu stays optional: hidden when the active approved profile has it switched off.
  const showVastu = custom || !profile.approved || profile.criteria.vastuEnabled;
  const isManual = p.source === "manual";
  // GIS/address homes are stored like manual entries and can be edited to add
  // the facts county data doesn't carry (beds, baths, lot).
  const editable = isManual || p.source === "gis";
  const coverage = dataCoverage(p.vastu);

  // Per-fact provenance tag when a licensed listing was cross-referenced.
  const mlsFields = p.mls?.fields ?? {};
  const tagFor = (f: "beds" | "baths" | "sqft" | "yearBuilt" | "lotAcres") => {
    switch (mlsFields[f]) {
      case "mls":
        return { text: "MLS", tone: "mls" as const };
      case "corroborated":
        return { text: "✓ MLS", tone: "ok" as const };
      case "conflict":
        return { text: "⚠ differs", tone: "warn" as const };
      default:
        return null;
    }
  };

  // Unknown facts (common for GIS/address lookups) read "Unknown", never "0".
  const facing = p.vastu.facingDirection.value;
  const facts = [
    {
      Icon: Compass,
      // Building front (street side) is an estimate unless a person confirmed it — never shown as the door.
      label: facing
        ? p.vastu.facingDirection.source === "manual" || p.source === "mock"
          ? `Faces ${DIRECTION_LABEL[facing]}`
          : `Front likely ${DIRECTION_LABEL[facing]} (estimate)`
        : "Facing to confirm",
      tag: null,
    },
    { Icon: Bed, label: p.beds > 0 ? `${p.beds} beds` : "Beds unknown", tag: tagFor("beds") },
    { Icon: Bath, label: p.baths > 0 ? `${formatBaths(p.baths)} baths` : "Baths unknown", tag: tagFor("baths") },
    { Icon: Ruler, label: p.sqft > 0 ? formatSqft(p.sqft) : "Size unknown", tag: tagFor("sqft") },
    { Icon: Trees, label: p.lotAcres > 0 ? `${formatAcres(p.lotAcres)} lot` : "Lot unknown", tag: tagFor("lotAcres") },
    { Icon: Car, label: p.driveMinutes != null ? formatDriveTime(p.driveMinutes) : "Commute unknown", tag: null },
    { Icon: Calendar, label: p.yearBuilt ? `Built ${p.yearBuilt}` : "Year unknown", tag: tagFor("yearBuilt") },
    { Icon: Home, label: HOME_TYPE_LABEL[p.homeType], tag: null },
  ];
  const tagClass = (tone: "mls" | "ok" | "warn") =>
    tone === "warn"
      ? "border-[color:var(--color-caution-soft)] bg-caution-soft/50 text-caution"
      : tone === "ok"
        ? "border-[color:var(--color-good-soft)] bg-good-soft/40 text-forest"
        : "border-line bg-surface-2 text-ink-2";

  function onDelete() {
    removeProperty(p.id);
    router.push("/feed");
  }

  return (
    <div className="space-y-8">
      {p.isDemo ? <FictionalBanner /> : null}
      {p.source === "rentcast" || p.source === "mls" ? <RealListingBanner source={p.source} /> : null}
      {p.source === "gis" ? <GisDerivedBanner /> : null}
      {isManual ? <ManualEntryBanner /> : null}

      {/* Hero */}
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="overflow-hidden rounded-lg border border-line">
          <div className="aspect-[16/10]">
            <PropertyImage imageKey={p.heroImage || p.id} url={p.floorPlanDataUrl ?? undefined} alt={p.address.line1} rounded="" />
          </div>
        </div>
        <div className="flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {custom ? <VerdictBadge level={a.verdict.level} /> : null}
              {p.newConstruction ? <Badge tone="info">New construction</Badge> : null}
              {isManual ? <Badge tone="neutral">Your entry</Badge> : null}
            </div>
            <h1 className="mt-3 font-display text-3xl font-semibold text-ink" data-price-heading>
              {priceDisplay(p).primary}
            </h1>
            {priceDisplay(p).secondary ? <p className="text-sm text-muted" data-assessed>{priceDisplay(p).secondary}</p> : null}
            <p className="mt-1 text-lg text-ink">{p.address.line1}</p>
            <p className="text-sm text-muted">
              {[p.address.neighborhood, p.address.city, p.address.state].filter(Boolean).join(", ")} {p.address.zip}
            </p>
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm text-ink-2">
              {facts.map((f) => (
                <span key={f.label} className="inline-flex items-center gap-1.5">
                  <f.Icon size={15} aria-hidden /> {f.label}
                  {f.tag ? (
                    <span className={`rounded-pill border px-1.5 py-0.5 text-[0.6rem] font-medium leading-none ${tagClass(f.tag.tone)}`}>
                      {f.tag.text}
                    </span>
                  ) : null}
                </span>
              ))}
            </div>
            {p.mls ? (
              <p className="mt-3 text-xs text-muted">
                Beds, baths{p.mls.floorPlanUrl ? ", and floor plan" : ""} from a licensed{" "}
                <span className="font-medium text-ink-2">{p.mls.sourceMls.toUpperCase()}</span> listing ({p.mls.status}
                {p.mls.listedAt ? ` · updated ${new Date(p.mls.listedAt).toLocaleDateString()}` : ""}).
                {p.mls.coordConfirmed ? " Exact house confirmed from the listing's own location." : ""}
                {p.mls.discrepancies.length > 0
                  ? ` County and listing differ on ${p.mls.discrepancies
                      .map((d) => `${d.field} (${d.deltaPct}%)`)
                      .join(", ")} — the county record is shown.`
                  : ""}
              </p>
            ) : p.source === "gis" ? (
              <p className="mt-3 text-xs text-muted">
                Beds, baths, and floor plan aren&apos;t in public GIS. Connect a licensed MLS feed to auto-fill them
                when the home is listed, or add them yourself with &ldquo;Add details &amp; recalculate.&rdquo;
              </p>
            ) : null}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <SaveButton propertyId={p.id} />
            <CompareButton propertyId={p.id} />
            <AddToWorkspaceButton propertyId={p.id} />
            {editable ? (
              <>
                <Link
                  href={`/analyze/manual?id=${encodeURIComponent(p.id)}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-sm border border-line-strong bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-2 md:min-h-9"
                >
                  <Pencil size={14} aria-hidden /> {p.source === "gis" ? "Add details & recalculate" : "Edit & recalculate"}
                </Link>
                <button
                  type="button"
                  onClick={onDelete}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-sm border border-line-strong bg-surface px-3 text-sm font-medium text-fail hover:bg-surface-2 md:min-h-9"
                >
                  <Trash2 size={14} aria-hidden /> Delete
                </button>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {/* Constraint flags — stated requirements this home misses */}
      {a.constraints.length > 0 ? (
        <div className="rounded-lg border border-[color:var(--color-caution-soft)] bg-caution-soft/50 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-caution">
            <AlertTriangle size={15} aria-hidden /> Doesn&apos;t meet {a.constraints.length} of your stated requirements
          </p>
          <ul className="mt-2 space-y-1 text-sm text-ink-2">
            {a.constraints.map((c) => (
              <li key={c.key}>• {c.detail}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">
            A home that misses a requirement you set can&apos;t rank as a &ldquo;Strong Match,&rdquo; even when
            other scores are high.
          </p>
        </div>
      ) : null}

      {/* Scores */}
      <div>
        <FitSummary property={p} custom={custom} />
        <div className={`grid gap-3 ${custom ? (showVastu ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3") : showVastu ? "grid-cols-2" : "grid-cols-1 sm:max-w-xs"}`}>
          {([
            custom
              ? {
                  label: "Overall match",
                  v: a.verdict.level === "needs_verification" || (a.scores.personalMatch == null && a.scores.value == null) ? null : a.scores.overall,
                  na: "Needs checking first",
                  prov: false,
                }
              : null,
            showVastu
              ? {
                  label: "Vastu",
                  v: a.scores.vastuState === "insufficient_evidence" ? null : a.scores.vastu,
                  na: "Not enough data yet",
                  prov: a.scores.vastuState === "provisional",
                }
              : null,
            custom ? { label: "Personal fit", v: a.scores.personalMatch, na: "Not enough facts yet", prov: false } : null,
            { label: "Value", v: a.scores.value, na: "No comparable sales", prov: false },
          ] as ({ label: string; v: number | null; na: string; prov: boolean } | null)[])
            .filter((x): x is { label: string; v: number | null; na: string; prov: boolean } => x !== null)
            .map((s) => (
              <Card key={s.label}>
                <CardBody className="flex flex-col items-center gap-1 p-4">
                  {s.v == null ? (
                    <div className="flex h-[84px] flex-col items-center justify-center text-center" data-score-unavailable={s.label}>
                      <span className="font-display text-2xl font-semibold text-muted" aria-hidden>
                        —
                      </span>
                      <span className="text-xs font-semibold text-ink-2">{s.label}</span>
                      <span className="text-xs text-muted">{s.na}</span>
                    </div>
                  ) : (
                    <ScoreRing score={s.v} label={s.label} size={84} />
                  )}
                  {s.prov && s.v != null ? <span className="text-xs text-muted">Provisional</span> : null}
                </CardBody>
              </Card>
            ))}
        </div>
        <p className="mt-2 text-center text-xs text-muted">
          {custom
            ? "Overall match is weighted by your priorities and capped by dealbreakers and unmet requirements — not a simple average. "
            : a.scores.value == null
              ? "Value needs source-backed comparable sales; none are available for this home. "
              : p.source === "mock"
                ? "Value compares the price with sample (fictional) nearby sales. "
                : "Value compares the asking price with the comparable sales listed below. "}
          {showVastu ? "Expand any Vastu category below to see its evidence and rule." : null}
        </p>

        {/* Data coverage — shown separately from Vastu alignment */}
        <div className="mt-3 flex flex-col items-center gap-1">
          <div className="flex items-center gap-2 text-xs text-muted">
            <span>Data coverage: {coverage.known}/{coverage.total} attributes known ({Math.round(coverage.ratio * 100)}%)</span>
            {!coverage.sufficient ? <Badge tone="caution">Scores provisional</Badge> : <Badge tone="good">Well-covered</Badge>}
          </div>
          {!coverage.sufficient ? (
            <p className="max-w-md text-center text-[0.7rem] text-muted">
              Too little verified information to treat these aggregate scores as firm — they&apos;re a
              provisional read until more is confirmed. Coverage is distinct from alignment: a home can be
              well-covered and score low, or barely covered and score high on what little is known.
            </p>
          ) : null}
        </div>
      </div>

      {/* Main grid */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <div className="space-y-6">
          {custom ? (
          <Card>
            <CardBody>
              <div className="flex items-center justify-between gap-3">
                <Eyebrow>Advisor recommendation</Eyebrow>
                {ai.isMock ? (
                  <span className="text-[0.65rem] font-medium uppercase tracking-wide text-muted">Grounded demo advisor</span>
                ) : null}
              </div>
              <h2 className="mt-2 font-display text-2xl font-semibold text-ink">{ai.headline}</h2>
              <div className="mt-3 space-y-3">
                {ai.reasoning.map((para, i) => (
                  <p key={i} className="text-[0.95rem] leading-relaxed text-ink-2">{para}</p>
                ))}
              </div>
              {a.violations.length > 0 ? (
                <div className="mt-4 rounded-md border border-[color:var(--color-concern-soft)] bg-concern-soft/60 p-3">
                  <p className="text-sm font-semibold text-concern">Dealbreakers triggered</p>
                  <ul className="mt-1 space-y-0.5 text-sm text-ink-2">
                    {a.violations.map((v) => (
                      <li key={v.dealbreaker}>• {DEALBREAKER_LABEL[v.dealbreaker]} — {v.detail}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardBody>
          </Card>
          ) : null}

          {showVastu ? (
          <Card>
            <CardBody>
              <div className="flex items-center justify-between">
                <Eyebrow>Vastu analysis</Eyebrow>
                <span className="text-xs text-muted">{a.vastu.categories.length} categories</span>
              </div>
              {a.vastu.assessment ? <VastuAssessmentSummary assessment={a.vastu.assessment} /> : null}
              <p className="mt-3 text-sm text-ink-2">
                Each area shows its score, how confident we are in the underlying data, and — on expand — the
                exact evidence and scoring rule behind it. Areas we don&apos;t know yet aren&apos;t counted.
              </p>
              <div className="mt-2">
                {a.vastu.categories.map((c) => (
                  <CategoryAnalysisRow key={c.key} category={c} />
                ))}
              </div>
            </CardBody>
          </Card>
          ) : null}

          <Card>
            <CardBody>
              <CompsTable property={p} />
            </CardBody>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <Card>
            <CardBody>
              <Eyebrow>Lot &amp; orientation</Eyebrow>
              <div className="mt-3">
                <CompassDiagram vastu={p.vastu} />
              </div>
            </CardBody>
          </Card>

          {p.orientation ? (
            <Card>
              <CardBody>
                <OrientationConfirm property={p} />
              </CardBody>
            </Card>
          ) : null}

          {!p.isDemo ? (
            <Card>
              <CardBody>
                <InteriorRoomsCard property={p} />
              </CardBody>
            </Card>
          ) : null}

          {showVastu ? (
          <Card>
            <CardBody>
              <Eyebrow>Correctability</Eyebrow>
              {a.correctabilityScore == null ? (
                <p className="mt-3 text-sm text-ink-2" data-correctability="none">
                  {a.vastu.assessment?.state === "insufficient_evidence"
                    ? "Not assessed — too little is known about this home to say what would need changing."
                    : "No assessed conflict among the factors that are known. Unknown factors aren't assumed to be fine."}
                </p>
              ) : (
                <div className="mt-3 flex items-center gap-4">
                  <ScoreRing score={a.correctabilityScore} size={72} />
                  <p className="text-sm text-ink-2">
                    How practical it may be to address the known Vastu considerations, conceptually. Not a feasibility
                    check or a cost estimate — structural, permit and inspection questions need a qualified professional.
                  </p>
                </div>
              )}
            </CardBody>
          </Card>
          ) : null}

          <Card>
            <CardBody>
              <Eyebrow>Your take</Eyebrow>
              <p className="mt-1 text-sm text-ink-2">Tell the advisor how you feel — it tunes what it surfaces next.</p>
              <div className="mt-3">
                <FeedbackButtons propertyId={p.id} />
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardBody>
              <Eyebrow>Methodology</Eyebrow>
              <dl className="mt-2 space-y-1 text-xs text-muted">
                <div className="flex justify-between gap-2"><dt>Scoring</dt><dd className="text-ink-2">{a.scoringVersion}</dd></div>
                <div className="flex justify-between gap-2"><dt>Vastu methodology</dt><dd className="text-ink-2">{a.vastu.methodologyVersion}</dd></div>
                <div className="flex justify-between gap-2"><dt>Strictness</dt><dd className="text-ink-2 capitalize">{a.vastu.strictness}</dd></div>
              </dl>
              <p className="mt-2 text-xs text-muted">
                Scores are deterministic and reproducible. Full rules are in each category&apos;s evidence
                drawer and the docs.
              </p>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
