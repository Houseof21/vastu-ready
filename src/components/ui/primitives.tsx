import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

/** Layout container. */
export function Container({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("container-page", className)} {...props} />;
}

/** Card surface — border + subtle elevation, not heavy shadow. */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("rounded-lg border border-line bg-surface", className)}
      {...props}
    />
  );
}

export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5 sm:p-6", className)} {...props} />;
}

export function Eyebrow({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn(
        "text-[0.8rem] font-semibold text-ink-2",
        className,
      )}
      {...props}
    />
  );
}

const badge = cva(
  "inline-flex items-center gap-1 rounded-pill border px-2.5 py-0.5 text-xs font-semibold",
  {
    variants: {
      tone: {
        neutral: "border-line bg-surface-2 text-ink-2",
        forest: "border-transparent bg-selected text-selected-text",
        sage: "border-transparent bg-selected text-selected-text",
        gold: "border-transparent bg-review-soft text-review",
        strong: "border-transparent bg-confirmed-soft text-confirmed",
        good: "border-transparent bg-confirmed-soft text-confirmed",
        caution: "border-transparent bg-review-soft text-review",
        concern: "border-transparent bg-fail-soft text-fail",
        info: "border-transparent bg-estimated-soft text-estimated",
        confirmed: "border-transparent bg-confirmed-soft text-confirmed",
        estimated: "border-transparent bg-estimated-soft text-estimated",
        review: "border-transparent bg-review-soft text-review",
        fail: "border-transparent bg-fail-soft text-fail",
        unknown: "border-transparent bg-unknown-soft text-unknown",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

type BadgeProps = React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>;

/** Status pill — always paired with a text label (meaning never by color alone). */
export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badge({ tone }), className)} {...props} />;
}

export { badge };
