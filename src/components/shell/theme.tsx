"use client";

import * as React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Theme preference: "system" (default), "light" or "dark", persisted in
 * localStorage. The inline script in the root layout applies it before first
 * paint; this component keeps it in sync afterwards.
 */
export type ThemePref = "system" | "light" | "dark";
import { THEME_KEY as KEY } from "./theme-script";


function apply(pref: ThemePref) {
  const dark = pref === "dark" || (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onSys = () => {
    if (readPref() === "system") apply("system");
  };
  mq.addEventListener("change", onSys);
  return () => {
    listeners.delete(fn);
    mq.removeEventListener("change", onSys);
  };
}

export function useTheme(): [ThemePref, (p: ThemePref) => void] {
  const pref = React.useSyncExternalStore(subscribe, readPref, () => "system" as ThemePref);
  const set = React.useCallback((p: ThemePref) => {
    try {
      localStorage.setItem(KEY, p);
    } catch {
      /* storage unavailable: apply for this page only */
    }
    apply(p);
    listeners.forEach((l) => l());
  }, []);
  return [pref, set];
}

const OPTIONS: { value: ThemePref; label: string; icon: React.ReactNode }[] = [
  { value: "light", label: "Light", icon: <Sun size={16} aria-hidden /> },
  { value: "dark", label: "Dark", icon: <Moon size={16} aria-hidden /> },
  { value: "system", label: "System", icon: <Monitor size={16} aria-hidden /> },
];

/** Segmented control; `compact` shows icons only (accessible names kept). */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [pref, setPref] = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex rounded-sm border border-line bg-surface-2 p-0.5">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={pref === o.value}
          aria-label={o.label}
          title={o.label}
          onClick={() => setPref(o.value)}
          className={cn(
            "inline-flex min-h-9 items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium",
            pref === o.value ? "bg-surface text-ink shadow-xs" : "text-ink-2 hover:text-ink",
          )}
        >
          {o.icon}
          {compact ? null : o.label}
        </button>
      ))}
    </div>
  );
}
