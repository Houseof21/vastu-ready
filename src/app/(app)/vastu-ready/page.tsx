"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Container, Card, CardBody, Badge } from "@/components/ui/primitives";
import { Button, ButtonLink } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import type { Property } from "@/domain/property";
import type { GisOrientationResult } from "@/providers/gis/orientation-from-gis";

type Result = { requested: string; property?: Property; gis?: GisOrientationResult; message?: string };
type Lookup = { ok?: boolean; property?: Property | null; gis?: GisOrientationResult; message?: string; error?: string };

export default function VastuReadyPage() {
  const [input, setInput] = React.useState("");
  const [results, setResults] = React.useState<Result[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const { upsertProperty } = useUserState();
  const router = useRouter();
  const lines = [...new Map(input.split("\n").map(s=>s.trim()).filter(Boolean).map(s=>[s.toLowerCase(),s])).values()];
  async function run() {
    if (busy || !lines.length || lines.length > 15) return;
    setBusy(true); setResults([]); setError("");
    try {
      for (const requested of lines) {
        try {
          const response = await fetch("/api/vastu-ready?address="+encodeURIComponent(requested));
          const data = await response.json() as Lookup;
          if (response.status === 401 || response.status === 402) { setError("Sign in with an active Pro or Brokerage plan to use Vastu Ready."); break; }
          const result: Result = data.ok && data.property ? { requested, property:data.property, gis:data.gis } :
            { requested, message:data.gis?.message || data.message || data.error || "Unable to verify this property." };
          setResults(current=>[...current,result]);
        } catch { setResults(current=>[...current,{requested,message:"Lookup unavailable. No property was analyzed."}]); }
      }
    } finally { setBusy(false); }
  }
  return (
    <Container className="py-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <div>
          <Badge tone="caution">Pro &amp; Brokerage</Badge>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-ink">Vastu Ready</h1>
          <p className="mt-2 text-ink-2">Evidence-based screening for up to 15 homes at once. Confirm the exact property, review orientation estimates, then open a report to add north-aligned floor-plan evidence and verify the entrance.</p>
        </div>
        <Card><CardBody>
          <label htmlFor="vastu-addresses" className="text-sm font-medium text-ink">Property addresses (one per line)</label>
          <textarea id="vastu-addresses" value={input} disabled={busy} onChange={e=>setInput(e.target.value)} rows={6} placeholder="123 Main St, Raleigh, NC 27609" className="mt-2 w-full rounded-lg border border-line bg-surface p-3 text-ink focus-visible:ring-2 focus-visible:ring-forest" />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted" aria-live="polite">{lines.length} / 15 addresses{busy ? ` · ${results.length} checked` : ""}</p>
            <Button disabled={busy || !lines.length || lines.length>15} onClick={run}>{busy?"Checking properties…":"Screen properties"}</Button>
          </div>
          {lines.length>15 && <p role="alert" className="mt-2 text-sm text-ink-2">Enter no more than 15 unique addresses.</p>}
          {error && <p role="alert" className="mt-2 text-sm text-ink-2">{error}</p>}
        </CardBody></Card>
        <Card><CardBody>
          <h2 className="font-display text-lg font-semibold text-ink">What the tool can verify</h2>
          <p className="mt-2 text-sm text-ink-2">GIS provides parcel and footprint evidence, not the main door or interior. Licensed listings can add facts and floor plans only when connected and matched. No aggregate Vastu score is generated from incomplete evidence. AI floor-plan interpretation is not part of this screening workflow; open a report to map rooms and confirm orientation.</p>
          <ButtonLink href="/analyze/manual" variant="secondary" className="mt-3">Enter property details manually</ButtonLink>
        </CardBody></Card>
        <section aria-label="Screening results" aria-live="polite" className="space-y-3">
          {results.map((r,i)=><Card key={r.requested+i}><CardBody>
            <h2 className="font-display text-lg font-semibold text-ink">{r.requested}</h2>
            {r.property ? <>
              <p className="mt-1 text-sm text-ink-2">Matched address: {r.property.address.line1}</p>
              <p className="mt-2 text-sm text-ink-2">Building frontage: {r.gis?.orientation?.frontageEstimate?.cardinal ? `${r.gis.orientation.frontageEstimate.cardinal} (estimate)` : "Unresolved — confirm on map"}</p>
              <p className="text-sm text-ink-2">Main entrance and room zones: confirmation required.</p>
              <Button className="mt-3" variant="secondary" onClick={()=>{upsertProperty(r.property!);router.push("/property/"+r.property!.id);}}>Open full report</Button>
            </> : <p className="mt-2 text-sm text-ink-2">Unable to verify — {r.message}</p>}
          </CardBody></Card>)}
        </section>
      </div>
    </Container>
  );
}
