"use client";

import * as React from "react";
import Link from "next/link";
import { CalendarCheck2, CalendarClock } from "lucide-react";
import { useUserState } from "@/components/providers/user-state";
import { useAllProperties } from "@/lib/use-scored";
import { normalizeWorkspace, participant, TOUR_STATUS_V2_LABEL, type TourStatusV2 } from "@/domain/shared-workspace";
import { EmptyState, PageHeader } from "@/components/ui/status";
import { formatWhen } from "@/components/workspace/home-card";
import { cn } from "@/lib/cn";

const GROUPS: { key: string; label: string; statuses: TourStatusV2[] }[] = [
  { key: "requested", label: "Requested — not booked yet", statuses: ["requested", "suggested"] },
  { key: "scheduled", label: "Scheduled", statuses: ["scheduled"] },
  { key: "past", label: "Toured or cancelled", statuses: ["completed", "cancelled"] },
];

/** Showings across workspaces. Requests and suggestions are listed apart from booked appointments. */
export default function ToursPage() {
  const { workspaces, role } = useUserState();
  const props = useAllProperties();
  const tours = workspaces.flatMap((raw) => {
    const w = normalizeWorkspace(raw);
    return w.tours.map((t) => ({ t, w, h: w.sharedHomes.find((h) => h.propertyId === t.propertyId) }));
  });
  const addr = (id: string, ext?: string) => props.find((p) => p.id === id)?.address.line1 ?? ext ?? "Home";

  return (
    <div className="container-page max-w-4xl py-6">
      <PageHeader
        title={role === "realtor" ? "Showings" : "Tours"}
        description="Tour requests stay separate from booked appointments. A time is only shown as scheduled after the agent confirms it."
      />
      {tours.length === 0 ? (
        <EmptyState className="mt-6" icon={<CalendarClock size={20} />} title="No tours yet" body="Use “Want to see it” on a home in your shared workspace to request one." />
      ) : (
        <div className="mt-6 space-y-8">
          {GROUPS.map((g) => {
            const rows = tours
              .filter(({ t }) => t.v2Status && g.statuses.includes(t.v2Status))
              .sort((a, b) => (a.t.scheduledFor ?? "").localeCompare(b.t.scheduledFor ?? "") || b.t.at - a.t.at);
            if (!rows.length) return null;
            return (
              <section key={g.key} aria-labelledby={`tg-${g.key}`}>
                <h2 id={`tg-${g.key}`} className="text-base font-semibold text-ink">
                  {g.label} <span className="text-sm font-normal text-muted">({rows.length})</span>
                </h2>
                <ul className="mt-2 divide-y divide-line-2 rounded-lg border border-line bg-surface">
                  {rows.map(({ t, w, h }) => (
                    <li key={`${w.id}-${t.id}`}>
                      <Link href={`/workspace/${w.id}?home=${encodeURIComponent(t.propertyId)}`} className="flex min-h-16 flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-surface-2/60">
                        <span className="min-w-0">
                          <span className="block font-medium text-ink">{addr(t.propertyId, h?.external?.address)}</span>
                          <span className="block text-xs text-ink-2">
                            {role === "realtor" ? w.clientName : `With ${w.realtorName}`} · requested by {participant(w, t.requestedById ?? "")?.name ?? "someone"}
                            {t.preferredTimes && t.v2Status !== "scheduled" ? ` · prefers “${t.preferredTimes}”` : ""}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-xs font-semibold",
                            t.v2Status === "scheduled" ? "bg-confirmed-soft text-confirmed" : t.v2Status === "cancelled" || t.v2Status === "completed" ? "bg-unknown-soft text-unknown" : "bg-estimated-soft text-estimated",
                          )}
                        >
                          {t.v2Status === "scheduled" ? <CalendarCheck2 size={13} aria-hidden /> : <CalendarClock size={13} aria-hidden />}
                          {TOUR_STATUS_V2_LABEL[t.v2Status!]}
                          {t.v2Status === "scheduled" && t.scheduledFor ? ` · ${formatWhen(t.scheduledFor)}` : ""}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
