"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Accessible modal: traps focus, closes on Escape or backdrop, restores focus to
 * the opener, and locks page scroll. `variant="sheet"` slides from the bottom on
 * phones; `variant="drawer"` docks to the right (filters, details).
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  variant = "dialog",
  className,
  hideTitle = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  variant?: "dialog" | "sheet" | "drawer";
  className?: string;
  hideTitle?: boolean;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();
  const descId = React.useId();

  React.useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const node = ref.current;
    const focusables = () =>
      Array.from(node?.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])') ?? []).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
    (node?.querySelector<HTMLElement>("[data-autofocus]") ?? focusables()[0] ?? node)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      } else if (e.key === "Tab") {
        const f = focusables();
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prevOverflow;
      opener?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  const panel = {
    dialog: "relative m-auto w-[min(100%-2rem,36rem)] max-h-[min(90dvh,48rem)] rounded-xl",
    sheet: "absolute inset-x-0 bottom-0 max-h-[85dvh] rounded-t-xl md:relative md:m-auto md:w-[min(100%-2rem,32rem)] md:rounded-xl",
    drawer: "absolute inset-y-0 right-0 w-full max-w-[26rem] md:rounded-l-xl",
  }[variant];

  return (
    <div className="fixed inset-0 z-[60] flex" role="presentation">
      <div className="absolute inset-0 bg-overlay" aria-hidden onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cn("flex flex-col overflow-hidden border border-line bg-elevated text-ink shadow-lg outline-none", panel, className)}
      >
        <div className={cn("flex items-start justify-between gap-3 border-b border-line-2 px-5 py-4", hideTitle && "sr-only")}>
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold leading-tight">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="mt-1 text-sm text-ink-2">
                {description}
              </p>
            ) : null}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-m-1 grid h-11 w-11 shrink-0 place-items-center rounded-sm text-ink-2 hover:bg-surface-2 hover:text-ink">
            <X size={20} aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-2 px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}
