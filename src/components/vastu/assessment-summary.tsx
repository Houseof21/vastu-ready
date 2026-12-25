import type { VastuAssessment } from "@/domain/vastu/assessment";

const CONFIDENCE_LABEL: Record<VastuAssessment["confidence"], string> = {
  high: "High — mostly confirmed facts",
  medium: "Medium — partly estimated",
  low: "Low — mostly estimated or reported",
  none: "None yet",
};

const STATUS_LABEL: Record<VastuAssessment["pack"]["status"], string> = {
  research_only: "research only",
  draft: "draft, not yet reviewed by a Vastu practitioner",
  practitioner_review: "in practitioner review",
  validated: "practitioner-reviewed",
  enabled: "practitioner-reviewed",
  retired: "retired",
};

/**
 * How much the Vastu score can be trusted: coverage, confidence, what's missing
 * and what to check next. Shown above the category breakdown on the report.
 */
export function VastuAssessmentSummary({ assessment: a }: { assessment: VastuAssessment }) {
  const pct = Math.round(a.coverage * 100);
  return (
    <section aria-label="How reliable this Vastu result is" className="mt-3 rounded-lg border border-line bg-surface-2 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-ink">
          {a.state === "insufficient_evidence" ? "Not enough data for a Vastu score yet" : a.state === "provisional" ? "Provisional result" : "Assessed"}
        </p>
        <p className="text-xs text-muted">{pct}% of factors known</p>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-pill bg-line" role="img" aria-label={`${pct}% of Vastu factors known`}>
        <div className="h-full rounded-pill bg-action" style={{ width: `${pct}%` }} />
      </div>
      <dl className="mt-3 grid gap-1 text-xs sm:grid-cols-2">
        <div className="flex gap-1"><dt className="text-muted">Confidence:</dt><dd className="text-ink-2">{CONFIDENCE_LABEL[a.confidence]}</dd></div>
        {a.state !== "insufficient_evidence" ? (
          <div className="flex gap-1">
            <dt className="text-muted">Evidence:</dt>
            <dd className="text-ink-2">
              {[
                a.evidenceMix.confirmed ? `${Math.round(a.evidenceMix.confirmed * 100)}% confirmed` : null,
                a.evidenceMix.estimated ? `${Math.round(a.evidenceMix.estimated * 100)}% estimated` : null,
                a.evidenceMix.reported ? `${Math.round(a.evidenceMix.reported * 100)}% reported` : null,
              ]
                .filter(Boolean)
                .join(" · ") || "—"}
            </dd>
          </div>
        ) : null}
      </dl>
      {a.missingCritical.length ? (
        <p className="mt-2 text-xs text-ink-2">
          <span className="font-semibold">Needed first:</span> {a.missingCritical.join(", ")}.
        </p>
      ) : null}
      {a.nextSteps.length ? (
        <div className="mt-2">
          <p className="text-xs font-semibold text-ink-2">To improve this result</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-2">
            {a.nextSteps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mt-2 text-xs text-muted">
        Method: {a.pack.id} v{a.pack.version} ({STATUS_LABEL[a.pack.status]}). Unknown factors add no points. A traditional
        architectural framework, not a prediction of outcomes or an official certification.
      </p>
    </section>
  );
}
