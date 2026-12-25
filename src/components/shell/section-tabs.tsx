"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { sectionFor } from "./nav-config";

/** Tabs for sections that group several pages (agent only). */
export function SectionTabs() {
  const pathname = usePathname() ?? "";
  const s = sectionFor(pathname);
  if (!s) return null;
  return (
    <nav aria-label="Section" className="container-page pt-4">
      <ul className="flex gap-1 overflow-x-auto border-b border-line">
        {s.tabs.map((t) => {
          const on = t.href === s.active;
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm font-medium ${on ? "border-action text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
