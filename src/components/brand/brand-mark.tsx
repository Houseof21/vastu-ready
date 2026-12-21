import { brand } from "@/config/brand";
import { cn } from "@/lib/cn";

/**
 * Provisional typographic identity: a square tile with the monogram plus the
 * wordmark in Manrope. Swap for the approved mark here once one exists.
 */
export function BrandMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-sm bg-brand font-display font-bold text-canvas", className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }}
    >
      {brand.monogram}
    </span>
  );
}

export function Wordmark({ className, showMark = true }: { className?: string; showMark?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      {showMark ? <BrandMark /> : null}
      <span className="font-display text-[1.05rem] font-semibold tracking-tight text-ink">{brand.name}</span>
    </span>
  );
}
