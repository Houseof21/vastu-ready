"use client";

import * as React from "react";
import { Compass, Check, RotateCw, Info, Maximize2, Minimize2 } from "lucide-react";
import type { Cardinal8, Zone } from "@/domain/types";
import { CARDINALS } from "@/domain/types";
import { zoneLabel, DIRECTION_LABEL } from "@/domain/directions";
import {
  outwardBearing,
  bearingToCardinal8,
  enteringBearing,
  normDeg,
  isNearSectorBoundary,
  NORTH_TYPE_LABEL,
  NEEDS_CONFIRMATION_LABEL,
  type NorthType,
  type OrientationEstimate,
  type NeedsConfirmationReason,
} from "@/domain/orientation";
import { Button } from "@/components/ui/button";
import { EvidenceIndicator } from "@/components/ui/status";

const BOX = 320;
const ZONES: (Zone)[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW", "CENTER"];

export type OrientationResult = {
  entranceFacing: OrientationEstimate;
  entranceLocationZone: Zone | null;
  buildingFrontage: Cardinal8 | null;
  northType: NorthType;
  planNorthDeg: number;
  needsConfirmation: NeedsConfirmationReason[];
};

type Pt = { x: number; y: number }; // fractions 0..1 of the box

/** Pre-fill the Studio with an existing estimate (e.g. GIS-derived) to confirm. */
export type OrientationSeed = {
  /** Outward (inside→outside) bearing to pre-point the arrow at. */
  outwardBearingDeg?: number | null;
  /** North needle angle on the plan (0 = north up). Default 0. */
  northScreenAngle?: number;
  northConfirmed?: boolean;
  northType?: NorthType;
  zone?: Zone | null;
  frontage?: Cardinal8 | null;
  /**
   * true only when the seed bearing is a recorded door. A street-side
   * (frontage) estimate pre-points the arrow as a hint but never counts as the
   * entrance being marked.
   */
  entranceKnown?: boolean;
};

const DOOR0: Pt = { x: 0.5, y: 0.62 };

/** Tip position that makes the outward arrow point at `bearing` with north up. */
function tipForBearing(bearing: number | null | undefined, northScreenAngle: number): Pt {
  if (bearing == null) return { x: 0.5, y: 0.28 };
  // Undo plan rotation: screen bearing = compass bearing - planNorth, planNorth = 360 - angle.
  const screen = normDeg(bearing - normDeg(360 - northScreenAngle));
  const rad = (screen * Math.PI) / 180;
  const L = 0.3;
  return {
    x: Math.min(1, Math.max(0, DOOR0.x + L * Math.sin(rad))),
    y: Math.min(1, Math.max(0, DOOR0.y - L * Math.cos(rad))),
  };
}

export function OrientationStudio({
  imageUrl,
  onConfirm,
  party = "buyer",
  seed,
}: {
  imageUrl?: string | null;
  onConfirm: (r: OrientationResult) => void;
  party?: "buyer" | "realtor";
  seed?: OrientationSeed;
}) {
  // North needle angle, clockwise from "up" (0 = north is up on the plan).
  const [northScreenAngle, setNorthScreenAngle] = React.useState(seed?.northScreenAngle ?? 0);
  const [northConfirmed, setNorthConfirmed] = React.useState(seed?.northConfirmed ?? false);
  const [northType, setNorthType] = React.useState<NorthType>(seed?.northType ?? "unknown");
  const [door, setDoor] = React.useState<Pt>(DOOR0);
  const [tip, setTip] = React.useState<Pt>(() => tipForBearing(seed?.outwardBearingDeg, seed?.northScreenAngle ?? 0));
  const [entranceSet, setEntranceSet] = React.useState(seed?.entranceKnown ?? false);
  const [zone, setZone] = React.useState<Zone | null>(seed?.zone ?? null);
  const [frontage, setFrontage] = React.useState<Cardinal8 | null>(seed?.frontage ?? null);
  const [confirmed, setConfirmed] = React.useState(false);
  const [full, setFull] = React.useState(false);
  React.useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [full]);

  const svgRef = React.useRef<SVGSVGElement>(null);
  const dragging = React.useRef<"door" | "tip" | null>(null);

  // plan-up points to this compass bearing (engine convention).
  const planNorthDeg = normDeg(360 - northScreenAngle);
  const dx = (tip.x - door.x) * BOX;
  const dy = (tip.y - door.y) * BOX; // y-down, matches engine
  const bearing = outwardBearing(dx, dy, planNorthDeg);
  const cardinal = bearing == null ? null : bearingToCardinal8(bearing);
  const nearBoundary = bearing != null && isNearSectorBoundary(bearing);

  const needs: NeedsConfirmationReason[] = [];
  if (!northConfirmed) needs.push("no_north");
  if (!entranceSet) needs.push("no_entrance");
  if (nearBoundary) needs.push("near_sector_boundary");

  function ptFromEvent(e: React.PointerEvent): Pt {
    const r = svgRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  }
  function onMove(e: React.PointerEvent) {
    if (!dragging.current) return;
    const p = ptFromEvent(e);
    if (dragging.current === "door") setDoor(p);
    else setTip(p);
    setConfirmed(false);
  }

  const estimate: OrientationEstimate = {
    bearingDeg: bearing,
    cardinal,
    northType,
    uncertaintyDeg: nearBoundary ? 20 : northConfirmed ? 8 : 25,
    confirmed,
    source: "manual",
  };

  function doConfirm() {
    setConfirmed(true);
    onConfirm({
      entranceFacing: { ...estimate, confirmed: true },
      entranceLocationZone: zone,
      buildingFrontage: frontage,
      northType,
      planNorthDeg,
      needsConfirmation: needs,
    });
  }

  const px = (p: Pt) => ({ cx: p.x * BOX, cy: p.y * BOX });
  const d = px(door);
  const t = px(tip);

  const studio = (
    <div className={full ? "grid min-h-0 flex-1 gap-5 overflow-y-auto p-4 md:p-6 lg:grid-cols-[minmax(0,1fr)_22rem]" : "grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]"}>
      {/* Canvas */}
      <div className="min-w-0">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${BOX} ${BOX}`}
          role="application"
          aria-label="Orientation canvas: drag the door and outside handles; rotate north with the slider"
          className={`mx-auto block aspect-square w-full touch-none rounded-lg border border-line bg-surface-2 ${full ? "max-w-[min(78dvh,100%)]" : "max-w-[30rem]"}`}
          onPointerMove={onMove}
          onPointerUp={() => (dragging.current = null)}
          onPointerLeave={() => (dragging.current = null)}
        >
          {imageUrl ? (
            <image href={imageUrl} x={0} y={0} width={BOX} height={BOX} preserveAspectRatio="xMidYMid meet" opacity={0.92} />
          ) : (
            <>
              {[1, 2].map((i) => (
                <g key={i} stroke="var(--color-line-2)">
                  <line x1={(BOX / 3) * i} y1={0} x2={(BOX / 3) * i} y2={BOX} />
                  <line x1={0} y1={(BOX / 3) * i} x2={BOX} y2={(BOX / 3) * i} />
                </g>
              ))}
              <text x={BOX / 2} y={BOX / 2} textAnchor="middle" fontSize={11} fill="var(--color-muted)">
                No plan uploaded — set north &amp; the outward arrow
              </text>
            </>
          )}

          {/* North needle (points where north is on the plan) */}
          <g transform={`translate(${BOX - 40}, 40) rotate(${northScreenAngle})`}>
            <circle r={22} fill="var(--color-surface)" stroke="var(--color-line)" opacity={0.9} />
            <line x1={0} y1={16} x2={0} y2={-16} stroke="var(--color-concern)" strokeWidth={2.5} />
            <polygon points="0,-20 -4,-12 4,-12" fill="var(--color-concern)" />
            <text x={0} y={-24} textAnchor="middle" fontSize={10} fontWeight={700} fill="var(--color-concern)">
              N
            </text>
          </g>

          {/* Outward arrow: door (inside) → tip (outside) */}
          <defs>
            <marker id="arrowhead" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--color-forest)" />
            </marker>
          </defs>
          <line x1={d.cx} y1={d.cy} x2={t.cx} y2={t.cy} stroke="var(--color-forest)" strokeWidth={3} markerEnd="url(#arrowhead)" />
          {/* Door handle */}
          <circle
            cx={d.cx}
            cy={d.cy}
            r={9}
            fill="var(--color-forest)"
            stroke="white"
            strokeWidth={2}
            style={{ cursor: "grab" }}
            onPointerDown={(e) => {
              dragging.current = "door";
              setEntranceSet(true);
              (e.target as Element).setPointerCapture?.(e.pointerId);
            }}
          />
          <text x={d.cx} y={d.cy + 22} textAnchor="middle" fontSize={9} fontWeight={600} fill="var(--color-forest)">
            Door
          </text>
          {/* Tip handle */}
          <circle
            cx={t.cx}
            cy={t.cy}
            r={8}
            fill="var(--color-surface)"
            stroke="var(--color-forest)"
            strokeWidth={2.5}
            style={{ cursor: "grab" }}
            onPointerDown={(e) => {
              dragging.current = "tip";
              setEntranceSet(true);
              (e.target as Element).setPointerCapture?.(e.pointerId);
            }}
          />
          <text x={t.cx} y={t.cy - 14} textAnchor="middle" fontSize={9} fontWeight={600} fill="var(--color-forest)">
            Outside
          </text>
        </svg>

        <div className="mx-auto mt-3 flex max-w-[30rem] items-start gap-2 rounded-sm bg-estimated-soft p-2.5 text-xs text-estimated">
          <Info size={14} className="mt-0.5 shrink-0" aria-hidden />
          <span>
            Stand inside at your main entrance and look outside. Confirm that this arrow points in the
            direction you are looking.
          </span>
        </div>
      </div>

      {/* Controls + readout */}
      <div className="space-y-4">
        {/* Readout */}
        <div className="rounded-lg border border-line bg-surface p-4">
          <dl className="grid grid-cols-3 gap-2 border-b border-line-2 pb-3 text-xs">
            <div>
              <dt className="text-ink-2">Main-door facing</dt>
              <dd className="mt-0.5 text-sm font-semibold text-ink">{cardinal ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-ink-2">Property facing</dt>
              <dd className="mt-0.5 text-sm font-semibold text-ink">{frontage ?? "Unknown"}</dd>
            </div>
            <div>
              <dt className="text-ink-2">Door zone</dt>
              <dd className="mt-0.5 text-sm font-semibold text-ink">{zone ? zoneLabel(zone) : "Unknown"}</dd>
            </div>
          </dl>
          <p className="mt-3 text-sm font-medium text-ink-2">Main-door facing (looking out)</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-3">
            <span className="font-display text-3xl font-semibold text-ink">
              {cardinal ? DIRECTION_LABEL[cardinal] : "—"}
            </span>
            <span className="text-sm text-muted">{bearing == null ? "" : `${Math.round(bearing)}°`}</span>
            <EvidenceIndicator state={confirmed ? "confirmed" : bearing == null ? "unknown" : "estimated"} subject="Facing" />
          </div>
          {bearing != null ? (
            <p className="mt-1 text-xs text-muted">
              You&apos;d walk in facing {bearingToCardinal8(enteringBearing(bearing))} — the opposite. We score the
              outward direction only.
            </p>
          ) : null}
          {needs.length > 0 ? (
            <ul className="mt-2 space-y-0.5">
              {needs.map((n) => (
                <li key={n} className="text-xs text-review">• {NEEDS_CONFIRMATION_LABEL[n]}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-confirmed">Ready to confirm.</p>
          )}
        </div>

        {/* North */}
        <div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-ink inline-flex items-center gap-1.5">
              <Compass size={14} /> Where is North on your plan?
            </span>
            <button
              type="button"
              onClick={() => setNorthScreenAngle(0)}
              className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-action hover:underline"
            >
              <RotateCw size={12} /> North is up
            </button>
          </div>
          <input
            type="range"
            min={0}
            max={359}
            value={northScreenAngle}
            onChange={(e) => {
              setNorthScreenAngle(Number(e.target.value));
              setConfirmed(false);
            }}
            aria-label="North direction on the plan, degrees"
            className="mt-2 h-8 w-full accent-[color:var(--color-concern)]"
          />
          <div className="mt-1 flex items-center justify-between">
            <span className="text-xs text-muted">Rotate the red needle to match the plan&apos;s north arrow ({northScreenAngle}°)</span>
            <label className="flex items-center gap-1.5 text-xs text-ink-2">
              <input type="checkbox" checked={northConfirmed} onChange={(e) => setNorthConfirmed(e.target.checked)} className="h-3.5 w-3.5 accent-[color:var(--color-forest)]" />
              North confirmed
            </label>
          </div>
          <select
            value={northType}
            onChange={(e) => setNorthType(e.target.value as NorthType)}
            aria-label="How north was determined"
            className="mt-2 h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-sm text-ink md:h-10"
          >
            {(Object.keys(NORTH_TYPE_LABEL) as NorthType[]).map((k) => (
              <option key={k} value={k}>{NORTH_TYPE_LABEL[k]}</option>
            ))}
          </select>
        </div>

        {/* Separate fields */}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium text-ink">Entrance location (zone)</span>
            <span className="mt-0.5 block text-xs text-muted">Where the door sits — not the same as facing.</span>
            <select value={zone ?? ""} onChange={(e) => setZone((e.target.value || null) as Zone | null)} className="mt-1 h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-sm text-ink md:h-10">
              <option value="">Unknown</option>
              {ZONES.map((z) => <option key={z} value={z}>{zoneLabel(z)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-medium text-ink">Building frontage</span>
            <span className="mt-0.5 block text-xs text-muted">The way the front elevation faces.</span>
            <select value={frontage ?? ""} onChange={(e) => setFrontage((e.target.value || null) as Cardinal8 | null)} className="mt-1 h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-sm text-ink md:h-10">
              <option value="">Unknown</option>
              {CARDINALS.map((c) => <option key={c} value={c}>{DIRECTION_LABEL[c]}</option>)}
            </select>
          </label>
        </div>

        <label className="block">
          <span className="text-sm font-medium text-ink">Or type the outward bearing (degrees from true north)</span>
          <input
            type="number"
            min={0}
            max={359}
            inputMode="numeric"
            placeholder="e.g. 90 for east"
            aria-label="Outward bearing in degrees, from inside the door looking out"
            onChange={(e) => {
              const v = Number(e.target.value);
              if (e.target.value === "" || !Number.isFinite(v)) return;
              setTip(tipForBearing(normDeg(v), northScreenAngle));
              setDoor(DOOR0);
              setEntranceSet(true);
              setConfirmed(false);
            }}
            className="mt-1 h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-sm text-ink md:h-10"
          />
        </label>

        <div className="flex items-center gap-2 pt-1">
          <Button size="md" onClick={doConfirm} disabled={bearing == null || !entranceSet || !northConfirmed} data-confirm-orientation>
            <Check size={15} /> Confirm orientation
          </Button>
          {confirmed ? (
            <span className="text-xs text-confirmed">Saved as {party}-confirmed.</span>
          ) : !entranceSet || !northConfirmed ? (
            <span className="text-xs text-muted" data-confirm-blocked>
              {!entranceSet ? "Drag the arrow from the door to the outside first" : "Check north on the plan, then tick “North confirmed”"}.
              Nothing is saved until you confirm.
            </span>
          ) : (
            <span className="text-xs text-muted">Nothing is saved until you confirm.</span>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <button type="button" onClick={() => setFull(true)} className="inline-flex min-h-10 items-center gap-1.5 rounded-sm border border-line-strong px-3 text-sm font-medium text-ink hover:bg-surface-2">
          <Maximize2 size={15} aria-hidden /> Full screen
        </button>
      </div>
      {full ? (
        <div role="dialog" aria-modal="true" aria-label="Orientation studio" className="fixed inset-0 z-[60] flex flex-col bg-canvas">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-base font-semibold text-ink">Orientation studio</h2>
            <button type="button" autoFocus onClick={() => setFull(false)} className="inline-flex min-h-11 items-center gap-1.5 rounded-sm border border-line-strong px-3 text-sm font-medium text-ink hover:bg-surface-2">
              <Minimize2 size={15} aria-hidden /> Exit full screen
            </button>
          </div>
          {studio}
        </div>
      ) : (
        studio
      )}
    </div>
  );
}
