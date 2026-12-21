"use client";

import { Bookmark, BookmarkCheck, GitCompare } from "lucide-react";
import { useUserState, COMPARE_LIMIT } from "@/components/providers/user-state";
import { cn } from "@/lib/cn";

export function SaveButton({ propertyId, className }: { propertyId: string; className?: string }) {
  const { isSaved, toggleSaved } = useUserState();
  const saved = isSaved(propertyId);
  return (
    <button
      type="button"
      onClick={() => toggleSaved(propertyId)}
      aria-pressed={saved}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-sm border px-3 text-sm font-medium transition-colors md:min-h-9",
        saved
          ? "border-action bg-selected text-selected-text"
          : "border-line-strong/50 bg-surface text-ink hover:bg-surface-2",
        className,
      )}
    >
      {saved ? <BookmarkCheck size={15} aria-hidden /> : <Bookmark size={15} aria-hidden />}
      {saved ? "Saved" : "Save"}
    </button>
  );
}

export function CompareButton({ propertyId, className }: { propertyId: string; className?: string }) {
  const { inCompare, toggleCompare, compare } = useUserState();
  const on = inCompare(propertyId);
  const full = !on && compare.length >= COMPARE_LIMIT;
  return (
    <button
      type="button"
      onClick={() => toggleCompare(propertyId)}
      aria-pressed={on}
      disabled={full}
      title={full ? `Compare up to ${COMPARE_LIMIT} homes` : undefined}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-sm border px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 md:min-h-9",
        on
          ? "border-action bg-selected text-selected-text"
          : "border-line-strong/50 bg-surface text-ink hover:bg-surface-2",
        className,
      )}
    >
      <GitCompare size={15} aria-hidden />
      {on ? "In compare" : "Compare"}
    </button>
  );
}
