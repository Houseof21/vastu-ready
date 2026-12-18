"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, Eyebrow } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { emptyIntake, intakeToCriteria, TIMEFRAME_LABEL, type IntakeAnswers } from "@/domain/intake";
import { emptySavedSearch } from "@/domain/search";
import { newWorkspace } from "@/domain/workspace";
import { CARDINALS, type Cardinal8 } from "@/domain/types";

const CITIES = ["Raleigh", "Cary", "Apex", "Morrisville", "Durham", "Chapel Hill", "Holly Springs", "Wake Forest", "Fuquay-Varina", "Garner"];
type Need = "required" | "preferred" | "no";
const NEED_LABEL: Record<Need, string> = { required: "Must have", preferred: "Nice to have", no: "Doesn't matter" };

const nowMs = () => Date.now();
type NeedKey = "primaryOnMain" | "guestOnMain" | "stepFree" | "office";

function NeedRow({ label, value, onChange }: { label: string; value: Need; onChange: (n: Need) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
      <span className="text-sm text-ink">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex gap-1">
        {(["required", "preferred", "no"] as Need[]).map((n) => (
          <button key={n} role="radio" aria-checked={value === n} onClick={() => onChange(n)} className={`rounded-pill border px-2.5 py-1 text-xs ${value === n ? "border-forest bg-sage-soft text-forest" : "border-line text-ink-2 hover:bg-surface-2"}`}>{NEED_LABEL[n]}</button>
        ))}
      </div>
    </div>
  );
}

const STEPS = ["Where & budget", "Layout", "Features", "Vastu (optional)", "Review"] as const;

/**
 * Guided intake: short, property-needs-only questions → a plain-English recap the
 * buyer (or agent with the buyer) approves before any profile is created.
 */
export function IntakeWizard() {
  const router = useRouter();
  const { role, workspaces, upsertWorkspace, upsertSavedSearch, realtorProfile } = useUserState();
  const [step, setStep] = React.useState(0);
  const [a, setA] = React.useState<IntakeAnswers>(emptyIntake);
  const [clientTarget, setClientTarget] = React.useState<string>("new");
  const [clientName, setClientName] = React.useState("");
  const { criteria, recap } = intakeToCriteria(a);
  const agent = role === "realtor";
  const set = <K extends keyof IntakeAnswers>(k: K, v: IntakeAnswers[K]) => setA((p) => ({ ...p, [k]: v }));
  const num = (v: string) => (v === "" ? null : Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);

  function save() {
    const t = nowMs().toString(36);
    let wsId: string | null = null;
    if (agent) {
      if (clientTarget === "new") {
        const ws = newWorkspace(`ws-${t}`, clientName.trim().slice(0, 80) || "New client", realtorProfile?.name || "Your Agent");
        upsertWorkspace(ws);
        wsId = ws.id;
      } else wsId = clientTarget;
    }
    const s = {
      ...emptySavedSearch(`ss-intake-${t}`),
      name: agent ? `${clientTarget === "new" ? clientName.trim() || "New client" : workspaces.find((w) => w.id === clientTarget)?.clientName} — intake` : "My search",
      criteria,
      workspaceId: wsId,
      updatedBy: agent ? ("agent" as const) : ("buyer" as const),
      updatedAt: nowMs(),
    };
    upsertSavedSearch(s);
    router.push(`/searches/${s.id}`);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Eyebrow>{agent ? "Client intake" : "Get started"}</Eyebrow>
      <h1 className="font-display text-3xl font-semibold text-ink">What does the right home look like?</h1>
      <p className="mt-1 text-sm text-ink-2">A few questions about the home itself. Skip anything that doesn&apos;t matter — you can change it all later.</p>
      <ol className="mt-5 flex flex-wrap gap-2 text-xs" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button onClick={() => setStep(i)} aria-current={step === i ? "step" : undefined} className={`rounded-pill border px-2.5 py-1 ${step === i ? "border-forest bg-sage-soft text-forest" : "border-line text-ink-2"}`}>{i + 1}. {s}</button>
          </li>
        ))}
      </ol>

      <Card className="mt-4">
        <CardBody>
          {step === 0 ? (
            <div className="space-y-4">
              <fieldset>
                <legend className="text-sm font-medium text-ink">Where?</legend>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {CITIES.map((c) => {
                    const on = a.areas.includes(c);
                    return <button key={c} aria-pressed={on} onClick={() => set("areas", on ? a.areas.filter((x) => x !== c) : [...a.areas, c])} className={`rounded-pill border px-2.5 py-1 text-xs ${on ? "border-forest bg-sage-soft text-forest" : "border-line text-ink-2 hover:bg-surface-2"}`}>{c}</button>;
                  })}
                </div>
              </fieldset>
              <div className="grid grid-cols-3 gap-3">
                <label className="text-xs text-ink-2">Max price ($)<input inputMode="numeric" value={a.budgetMax ?? ""} onChange={(e) => set("budgetMax", num(e.target.value))} className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" /></label>
                <label className="text-xs text-ink-2">Bedrooms (min)<input inputMode="numeric" value={a.bedsMin ?? ""} onChange={(e) => set("bedsMin", num(e.target.value))} className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" /></label>
                <label className="text-xs text-ink-2">Bathrooms (min)<input inputMode="decimal" value={a.bathsMin ?? ""} onChange={(e) => set("bathsMin", num(e.target.value))} className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" /></label>
              </div>
              <fieldset>
                <legend className="text-sm font-medium text-ink">When are you hoping to move?</legend>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(Object.keys(TIMEFRAME_LABEL) as (keyof typeof TIMEFRAME_LABEL)[]).map((k) => (
                    <button key={k} aria-pressed={a.timeframe === k} onClick={() => set("timeframe", k)} className={`rounded-pill border px-2.5 py-1 text-xs ${a.timeframe === k ? "border-forest bg-sage-soft text-forest" : "border-line text-ink-2 hover:bg-surface-2"}`}>{TIMEFRAME_LABEL[k]}</button>
                  ))}
                </div>
              </fieldset>
            </div>
          ) : step === 1 ? (
            <div className="divide-y divide-line-2">
              <NeedRow label="Primary bedroom on the main (entry) level" value={a.primaryOnMain} onChange={(n) => set("primaryOnMain" as NeedKey, n)} />
              <NeedRow label="A guest or second bedroom on the main level" value={a.guestOnMain} onChange={(n) => set("guestOnMain" as NeedKey, n)} />
              <NeedRow label="Step-free way into the home" value={a.stepFree} onChange={(n) => set("stepFree" as NeedKey, n)} />
              <NeedRow label="Office or study on the main level" value={a.office} onChange={(n) => set("office" as NeedKey, n)} />
            </div>
          ) : step === 2 ? (
            <div className="space-y-4">
              <label className="text-xs text-ink-2">Garage spaces (min)<input inputMode="numeric" value={a.garageMin ?? ""} onChange={(e) => set("garageMin", num(e.target.value))} className="mt-1 block w-28 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" /></label>
              <fieldset>
                <legend className="text-sm font-medium text-ink">Private pool</legend>
                <div className="mt-2 flex gap-1.5">
                  {(["want", "avoid", "either"] as const).map((p) => (
                    <button key={p} aria-pressed={a.pool === p} onClick={() => set("pool", p)} className={`rounded-pill border px-2.5 py-1 text-xs ${a.pool === p ? "border-forest bg-sage-soft text-forest" : "border-line text-ink-2 hover:bg-surface-2"}`}>{p === "want" ? "Would like one" : p === "avoid" ? "Rather not" : "Either way"}</button>
                  ))}
                </div>
              </fieldset>
            </div>
          ) : step === 3 ? (
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={a.vastu.enabled} onChange={(e) => set("vastu", { ...a.vastu, enabled: e.target.checked })} />
                Include Vastu preferences
              </label>
              <p className="text-xs text-muted">Optional. Traditional preferences, not scientific or financial guarantees.</p>
              {a.vastu.enabled ? (
                <>
                  <p className="text-sm text-ink">Which directions should the home face?</p>
                  <div className="flex flex-wrap gap-1.5">
                    {CARDINALS.map((c: Cardinal8) => {
                      const on = a.vastu.facings.includes(c);
                      return <button key={c} aria-pressed={on} onClick={() => set("vastu", { ...a.vastu, facings: on ? a.vastu.facings.filter((x) => x !== c) : [...a.vastu.facings, c] })} className={`rounded-md border px-2.5 py-1 text-xs ${on ? "border-forest bg-sage-soft text-forest" : "border-line text-ink-2"}`}>{c}</button>;
                    })}
                  </div>
                  <label className="flex items-center gap-2 text-sm text-ink-2">
                    <input type="checkbox" checked={a.vastu.strict} onChange={(e) => set("vastu", { ...a.vastu, strict: e.target.checked })} />
                    Facing is a must-have (otherwise a preference)
                  </label>
                </>
              ) : null}
            </div>
          ) : (
            <div>
              <p className="text-sm font-medium text-ink">Here&apos;s what we heard</p>
              {recap.length ? (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-2">{recap.map((r) => <li key={r}>{r}</li>)}</ul>
              ) : (
                <p className="mt-2 text-sm text-muted">Nothing set yet — every home would match.</p>
              )}
              {agent ? (
                <div className="mt-4">
                  <label className="text-xs text-ink-2">Save for
                    <select value={clientTarget} onChange={(e) => setClientTarget(e.target.value)} className="ml-2 rounded border border-line bg-surface px-2 py-1 text-sm">
                      <option value="new">A new client</option>
                      {workspaces.map((w) => <option key={w.id} value={w.id}>{w.clientName}</option>)}
                    </select>
                  </label>
                  {clientTarget === "new" ? <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Client name" aria-label="Client name" className="ml-2 rounded-lg border border-line bg-surface px-2.5 py-1 text-sm" /> : null}
                </div>
              ) : null}
              <p className="mt-3 text-xs text-muted">Please confirm this is right — nothing is saved until you do.</p>
            </div>
          )}
        </CardBody>
      </Card>
      <div className="mt-4 flex justify-between">
        <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>Back</Button>
        {step < STEPS.length - 1 ? (
          <Button onClick={() => setStep((s) => s + 1)}>Next</Button>
        ) : (
          <Button onClick={save} disabled={agent && clientTarget === "new" && !clientName.trim()}>Looks right — save</Button>
        )}
      </div>
    </div>
  );
}
