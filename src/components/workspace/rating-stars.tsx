"use client";

import * as React from "react";
import { Star } from "lucide-react";
import { RATING_LABEL, type Rating } from "@/domain/shared-workspace";
import { cn } from "@/lib/cn";

/** Editable 1–5 rating. Clicking the current value clears it (no rating is allowed). */
export function RatingInput({ value, onChange, disabled, label = "Your rating" }: { value?: Rating; onChange: (v: Rating | null) => void; disabled?: boolean; label?: string }) {
  const [hover, setHover] = React.useState<number | null>(null);
  const shown = hover ?? value ?? 0;
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex items-center" onMouseLeave={() => setHover(null)}>
      {([1, 2, 3, 4, 5] as Rating[]).map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={value === n ? `${RATING_LABEL[n]} (selected — press to clear)` : RATING_LABEL[n]}
          disabled={disabled}
          onMouseEnter={() => setHover(n)}
          onClick={() => onChange(value === n ? null : n)}
          className="grid h-11 w-9 place-items-center rounded-sm text-review hover:bg-surface-2 disabled:opacity-50 md:h-9 md:w-8"
        >
          <Star size={20} strokeWidth={1.8} aria-hidden className={cn(n <= shown ? "fill-current" : "text-line-strong")} />
        </button>
      ))}
      {value ? <span className="ml-1 text-xs text-ink-2">{value}/5</span> : <span className="ml-1 text-xs text-muted">Not rated</span>}
    </div>
  );
}

/** Read-only compact rating for one participant. */
export function RatingReadout({ value, name }: { value?: Rating; name: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-ink-2" aria-label={value ? `${name}: ${value} of 5` : `${name}: not rated`}>
      <span className="font-medium text-ink">{name}</span>
      {value ? (
        <>
          <Star size={13} aria-hidden className="fill-current text-review" />
          <span className="tabular-nums">{value}</span>
        </>
      ) : (
        <span className="text-muted">—</span>
      )}
    </span>
  );
}
