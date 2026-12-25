"use client";

import { useYouLabel } from "./viewer";
import * as React from "react";
import { AlertTriangle, CalendarCheck2, CalendarClock, ExternalLink, MessageSquare } from "lucide-react";
import type { SharedHome, Workspace } from "@/domain/workspace";
import type { Property } from "@/domain/property";
import type { MatchResult } from "@/domain/match";
import {
  DECISION_LABEL,
  SOURCE_LABEL,
  TOUR_STATUS_V2_LABEL,
  householdDisagreement,
  openTour,
  participant,
  participantsOf,
} from "@/domain/shared-workspace";
import { PropertyImage } from "@/components/vastu/property-image";
import { MatchSummary, relativeTime } from "@/components/ui/status";
import { RatingReadout } from "./rating-stars";
import { formatUsd } from "@/lib/format";
import { cn } from "@/lib/cn";

export function homeTitle(h: SharedHome, p?: Property): { line1: string; line2: string } {
  if (p) return { line1: p.address.line1, line2: `${p.address.city}, ${p.address.state}` };
  if (h.external) return { line1: h.external.address, line2: "Added by address" };
  return { line1: "Listing unavailable", line2: "This listing is no longer in the connected inventory" };
}

export function homeFacts(h: SharedHome, p?: Property): string {
  const beds = p?.beds ?? h.external?.beds;
  const baths = p?.baths ?? h.external?.baths;
  const sqft = p?.sqft ?? h.external?.sqft;
  return [beds != null ? `${beds} bd` : null, baths != null ? `${baths} ba` : null, sqft != null ? `${sqft.toLocaleString("en-US")} sqft` : null].filter(Boolean).join(" · ") || "Facts not provided";
}

export function TourChip({ ws, propertyId }: { ws: Workspace; propertyId: string }) {
  const t = openTour(ws, propertyId);
  if (!t?.v2Status) return null;
  const scheduled = t.v2Status === "scheduled";
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-xs font-semibold", scheduled ? "bg-confirmed-soft text-confirmed" : "bg-estimated-soft text-estimated")}>
      {scheduled ? <CalendarCheck2 size={13} aria-hidden /> : <CalendarClock size={13} aria-hidden />}
      {TOUR_STATUS_V2_LABEL[t.v2Status]}
      {scheduled && t.scheduledFor ? ` · ${formatWhen(t.scheduledFor)}` : null}
    </span>
  );
}

export function formatWhen(local: string): string {
  const d = new Date(local);
  if (Number.isNaN(d.getTime())) return local;
  return d.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function HomeListItem({
  ws,
  h,
  property,
  match,
  me,
  selected,
  unread,
  now,
  onOpen,
}: {
  ws: Workspace;
  h: SharedHome;
  property?: Property;
  match: MatchResult | null;
  me: string;
  selected: boolean;
  unread: number;
  now: number;
  onOpen: () => void;
}) {
  const you = useYouLabel();
  const t = homeTitle(h, property);
  const adder = participant(ws, h.addedById ?? "")?.name ?? "Someone";
  const buyers = participantsOf(ws);
  const last = [...(h.thread ?? [])].reverse().find((c) => !c.deletedAt);
  const myDecision = h.decisions?.[me];
  const disagree = householdDisagreement(ws, h);
  const price = property?.price ?? h.external?.price;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "group flex w-full gap-3 rounded-lg border p-3 text-left transition-colors",
        selected ? "border-action bg-selected/50" : "border-line bg-surface hover:border-line-strong",
        h.archivedAt && "opacity-70",
      )}
    >
      <div className="relative h-[72px] w-[88px] shrink-0 overflow-hidden rounded-sm bg-surface-2 sm:h-[96px] sm:w-[128px]">
        {property ? (
          <PropertyImage imageKey={property.heroImage || property.id} url={/^https?:\/\//.test(property.heroImage) ? property.heroImage : undefined} alt="" rounded="rounded-sm" />
        ) : (
          <div className="grid h-full place-items-center px-2 text-center text-[0.7rem] text-muted">
            <span>
              <ExternalLink size={16} aria-hidden className="mx-auto mb-1" />
              No photo
            </span>
          </div>
        )}
        {unread ? (
          <span className="absolute left-1.5 top-1.5 rounded-pill bg-action px-1.5 text-[0.68rem] font-semibold text-on-action">
            {unread} new<span className="sr-only"> updates</span>
          </span>
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <p className="tabular-nums text-[1.02rem] font-semibold text-ink">{price != null ? formatUsd(price) : "Price not provided"}</p>
          {myDecision ? <span className="text-xs font-medium text-ink-2">{you(true, participant(ws, me)?.name ?? "Buyer")}: {DECISION_LABEL[myDecision]}</span> : null}
        </div>
        <p className="truncate text-sm font-medium text-ink">{t.line1}</p>
        <p className="truncate text-xs text-ink-2">
          {t.line2} · {homeFacts(h, property)}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {match ? <MatchSummary match={match} max={1} /> : <span className="text-xs text-muted">{property ? "No requirements set" : "Fit unknown — not a listed home"}</span>}
          <TourChip ws={ws} propertyId={h.propertyId} />
          {disagree ? (
            <span className="inline-flex items-center gap-1 rounded-pill bg-review-soft px-2 py-0.5 text-xs font-semibold text-review">
              <AlertTriangle size={13} aria-hidden /> Household disagrees
            </span>
          ) : null}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5">
          {buyers.map((p) => (
            <RatingReadout key={p.id} name={you(p.id === me, p.role === "agent" ? "Agent" : p.name.split(" ")[0])} value={h.ratings?.[p.id]} />
          ))}
        </div>
        <p className="mt-1 truncate text-xs text-muted">
          {h.source === "system" ? SOURCE_LABEL.system : `Added by ${h.addedById === me ? "you" : adder}`} · {relativeTime(h.at, now)}
          {last ? (
            <>
              {" · "}
              <MessageSquare size={12} aria-hidden className="inline align-[-2px]" /> {you(last.authorId === me, last.authorName)}: {last.text}
            </>
          ) : null}
        </p>
      </div>
    </button>
  );
}
