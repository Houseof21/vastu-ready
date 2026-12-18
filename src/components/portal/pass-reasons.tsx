"use client";

import { PASS_REASON_LABEL, type PassReason } from "@/domain/feedback";

/** Optional structured reasons after a Pass — feeds criteria suggestions. */
export function PassReasons({ value, onChange }: { value: PassReason[]; onChange: (r: PassReason[]) => void }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1" role="group" aria-label="Why pass?">
      <span className="text-xs text-muted">Why pass? (optional)</span>
      {(Object.keys(PASS_REASON_LABEL) as PassReason[]).map((r) => {
        const on = value.includes(r);
        return (
          <button
            key={r}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== r) : [...value, r])}
            className={`rounded-pill border px-2 py-0.5 text-xs ${on ? "border-concern bg-concern-soft text-concern" : "border-line text-ink-2 hover:bg-surface-2"}`}
          >
            {PASS_REASON_LABEL[r]}
          </button>
        );
      })}
    </div>
  );
}
