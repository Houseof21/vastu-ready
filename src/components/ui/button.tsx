import * as React from "react";
import Link from "next/link";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

/**
 * Button system (docs/DESIGN_SYSTEM.md): 8px radius, 44px touch height on mobile.
 * Primary = jade action. Secondary = surface + visible outline. Destructive only
 * for destructive flows. One primary per panel.
 */
const button = cva(
  "inline-flex items-center justify-center gap-2 rounded-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap active:translate-y-px",
  {
    variants: {
      variant: {
        primary: "bg-action text-on-action hover:bg-action-hover",
        secondary: "border border-line-strong/60 bg-surface text-ink hover:bg-surface-2",
        ghost: "text-action hover:bg-selected",
        gold: "bg-gold text-on-action hover:opacity-90",
        destructive: "bg-concern text-on-action hover:opacity-90",
      },
      size: {
        sm: "h-11 px-3.5 text-[0.82rem] md:h-9",
        md: "h-11 px-5 text-sm",
        lg: "h-12 px-6 text-[0.95rem]",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof button>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return <button className={cn(button({ variant, size }), className)} {...props} />;
}

type ButtonLinkProps = React.ComponentProps<typeof Link> & VariantProps<typeof button>;

export function ButtonLink({ className, variant, size, ...props }: ButtonLinkProps) {
  return <Link className={cn(button({ variant, size }), className)} {...props} />;
}

export { button };
