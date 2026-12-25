"use client";

import { parseSearchText, applyClarification, type Clarification } from "@/domain/nl-search";
import { prefillFromCriteria } from "@/domain/intake";
import type { SearchCriteria } from "@/domain/criteria";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import {
  CONSTRUCTION_LABEL,
  RENOVATION_SCOPE_LABEL,
  emptyIntake,
  emptyPaths,
  intakeToCriteria,
  TIMEFRAME_LABEL,
  COMMUTE_MODE_LABEL,
  NEW_BUILD_TIMING_LABEL,
  WISHLIST,
  intakeExtras,
  type Commute,
  type WishKey,
  type Construction,
  type IntakeAnswers,
  type Need,
  type OpportunityPaths,
} from "@/domain/intake";
import { emptySavedSearch } from "@/domain/search";
import { validateCriteria } from "@/domain/criteria";
import { newWorkspace } from "@/domain/workspace";
import { CARDINALS, type Cardinal8 } from "@/domain/types";

const CITIES = ["Raleigh", "Cary", "Apex", "Morrisville", "Durham", "Chapel Hill", "Holly Springs", "Wake Forest", "Fuquay-Varina", "Garner"];
const NEED_LABEL: Record<Need, string> = { required: "Must have", preferred: "Nice to have", no: "Doesn't matter" };
const DRAFT_KEY = "vr-intake-draft";

const nowMs = () => Date.now();
type NeedKey = "primaryOnMain" | "guestOnMain" | "stepFree" | "office";

const chip = (on: boolean) =>
  `min-h-9 rounded-pill border px-3 py-1 text-sm ${on ? "border-forest bg-sage-soft text-forest" : "border-line text-ink-2 hover:bg-surface-2"}`;

/** Must have / Nice to have / Doesn't matter, plus an optional "Not sure — ask my agent". */
function NeedRow({ label, value, onChange, unsure }: {
  label: string;
  value: Need;
  onChange: (n: Need) => void;
  unsure?: { on: boolean; toggle: (on: boolean) => void };
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
      <span className="text-sm text-ink">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
        {(["required", "preferred", "no"] as Need[]).map((n) => {
          const on = value === n && !unsure?.on;
          return (
            <button key={n} type="button" role="radio" aria-checked={on} onClick={() => { unsure?.toggle(false); onChange(n); }} className={chip(on)}>
              {NEED_LABEL[n]}
            </button>
          );
        })}
        {unsure ? (
          <button type="button" role="radio" aria-checked={unsure.on} onClick={() => { onChange("no"); unsure.toggle(true); }} className={chip(unsure.on)}>
            Not sure, ask my agent
          </button>
        ) : null}
      </div>
    </div>
  );
}

const STEPS = ["Where & budget", "Layout", "Inside", "Outside & lot", "Commute", "Orientation", "Kind of home", "Review"] as const;
const S = { where: 0, layout: 1, inside: 2, outside: 3, commute: 4, orientation: 5, kind: 6, review: 7 } as const;
const HOME_TYPES = [["single_family", "House"], ["townhouse", "Townhouse"], ["condo", "Condo"]] as const;
const inputCls = "mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-sm";

function loadDraft(): { a: IntakeAnswers; step: number } | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as { a?: Partial<IntakeAnswers>; step?: number };
    if (!d.a) return null;
    return { a: { ...emptyIntake(), ...d.a }, step: Math.min(Math.max(0, Number(d.step) || 0), STEPS.length - 1) };
  } catch {
    return null;
  }
}

/**
 * Guided intake: short, property-needs-only questions → a plain-English recap the
 * buyer (or agent with the buyer) approves before any profile is created. Answers
 * are kept as a draft in this browser so the interview can be resumed.
 */
export function IntakeWizard() {
  const router = useRouter();
  const { role, workspaces, upsertWorkspace, upsertSavedSearch, realtorProfile } = useUserState();
  const [step, setStep] = React.useState(0);
  const [a, setA] = React.useState<IntakeAnswers>(emptyIntake);
  const [resumed, setResumed] = React.useState(false);
  const [clientTarget, setClientTarget] = React.useState<string>("new");
  const [clientName, setClientName] = React.useState("");
  const { criteria, recap } = intakeToCriteria(a);
  const issues = validateCriteria(criteria);
  const blocking = issues.some((i) => i.level === "error");
  const agent = role === "realtor";
  const set = <K extends keyof IntakeAnswers>(k: K, v: IntakeAnswers[K]) => setA((p) => ({ ...p, [k]: v }));
  const num = (v: string) => (v === "" ? null : Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);
  const paths: OpportunityPaths = a.paths ?? emptyPaths();
  const facing = a.facing ?? { values: [], need: "no" as Need };
  const entrance = a.entrance ?? { values: [], need: "no" as Need };
  const ask = a.askAgent ?? [];
  const unsure = (label: string) => ({
    on: ask.includes(label),
    toggle: (on: boolean) => set("askAgent", on ? [...ask.filter((x) => x !== label), label] : ask.filter((x) => x !== label)),
  });
  const wishNeed = (k: WishKey): Need => a.wishlist?.find((w) => w.key === k)?.need ?? "no";
  const setWish = (k: WishKey, n: Need) => {
    const rest = (a.wishlist ?? []).filter((w) => w.key !== k);
    set("wishlist", n === "no" ? rest : [...rest, { key: k, need: n }]);
  };
  const commutes: Commute[] = a.commutes ?? [];
  const setCommute = (i: number, c: Partial<Commute>) => set("commutes", commutes.map((x, j) => (j === i ? { ...x, ...c } : x)));
  const newBuildAsked = a.construction === "new_only" || a.construction === "new_preferred";
  const nb = a.newBuild ?? { timing: "either" as const, builderOrCommunity: "", targetDate: "" };
  const homeTypes = a.homeTypes ?? [];

  // Resume a saved draft once, then keep the draft current. Saving waits until
  // loading is done so an empty first render can't overwrite the stored draft.
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    void (async () => {
      await Promise.resolve();
      const d = loadDraft();
      // Only a draft with real answers counts as "in progress".
      if (d && (d.step > 0 || JSON.stringify(d.a) !== JSON.stringify(emptyIntake()))) {
        setA(d.a);
        setStep(d.step);
        setResumed(true);
      }
      setReady(true);
    })();
  }, []);
  React.useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ a, step }));
    } catch {
      // storage unavailable: the interview still works for this visit
    }
  }, [a, step, ready]);

  // Skipping keeps anything already answered on that step and just moves on;
  // the summary lists skipped sections so the agent knows to ask later.
  const markSkipped = (names: string[], on: boolean) =>
    setA((p) => {
      const cur = p.skipped ?? [];
      return { ...p, skipped: on ? [...cur.filter((x) => !names.includes(x)), ...names] : cur.filter((x) => !names.includes(x)) };
    });
  function next() {
    markSkipped([STEPS[step]], false);
    setStep((s) => s + 1);
  }
  function skip(toEnd: boolean) {
    markSkipped(toEnd ? STEPS.slice(step, S.review) : [STEPS[step]], true);
    setStep(toEnd ? S.review : step + 1);
  }

  function startOver() {
    try {
      window.localStorage.removeItem(DRAFT_KEY);
    } catch {}
    setA(emptyIntake());
    setStep(0);
    setResumed(false);
  }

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
      paths,
      extras: intakeExtras(a),
      workspaceId: wsId,
      updatedBy: agent ? ("agent" as const) : ("buyer" as const),
      updatedAt: nowMs(),
    };
    upsertSavedSearch(s);
    try {
      window.localStorage.removeItem(DRAFT_KEY);
    } catch {}
    router.push(`/searches/${s.id}`);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-[1.75rem] font-semibold tracking-tight text-ink md:text-[2rem]">What does the right home look like?</h1>
      <p className="mt-1 text-sm text-ink-2">
        A few questions about the home itself, about 5 minutes. &ldquo;Doesn&apos;t matter&rdquo; is always a fine answer, and you can change everything later.
      </p>
      {resumed ? (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-2" role="status">
          Picked up where you left off.
          <button type="button" className="font-medium text-action hover:underline" onClick={startOver}>Start over</button>
        </p>
      ) : null}
      <ol className="mt-5 flex flex-wrap gap-2 text-xs" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button type="button" onClick={() => setStep(i)} aria-current={step === i ? "step" : undefined} className={`rounded-pill border px-2.5 py-1 ${step === i ? "border-forest bg-sage-soft text-forest" : "border-line text-ink-2"}`}>
              {i + 1}. {s}
            </button>
          </li>
        ))}
      </ol>

      {step < S.review ? (
        <p className="mt-2 text-xs text-muted">
          Every question is optional.{" "}
          <button type="button" className="font-medium text-action hover:underline" onClick={() => skip(true)}>Skip to the summary</button>
        </p>
      ) : null}
      <Card className="mt-4">
        <CardBody>
          {step === S.where ? (
            <div className="space-y-5">
              <DescribeIt onApply={(patch) => setA((cur) => ({ ...cur, ...patch }))} />
              <fieldset>
                <legend className="text-sm font-medium text-ink">Where?</legend>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {CITIES.map((c) => {
                    const on = a.areas.includes(c);
                    return (
                      <button key={c} type="button" aria-pressed={on} onClick={() => set("areas", on ? a.areas.filter((x) => x !== c) : [...a.areas, c])} className={chip(on)}>
                        {c}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="text-xs text-ink-2">Min price ($)<input inputMode="numeric" value={a.budgetMin ?? ""} onChange={(e) => set("budgetMin", num(e.target.value))} className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-sm" /></label>
                <label className="text-xs text-ink-2">Max price ($)<input inputMode="numeric" value={a.budgetMax ?? ""} onChange={(e) => set("budgetMax", num(e.target.value))} className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-sm" /></label>
                <label className="text-xs text-ink-2">Bedrooms (min)<input inputMode="numeric" value={a.bedsMin ?? ""} onChange={(e) => set("bedsMin", num(e.target.value))} className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-sm" /></label>
                <label className="text-xs text-ink-2">Bathrooms (min)<input inputMode="decimal" value={a.bathsMin ?? ""} onChange={(e) => set("bathsMin", num(e.target.value))} className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-sm" /></label>
              </div>
              <fieldset>
                <legend className="text-sm font-medium text-ink">Type of home</legend>
                <p className="text-xs text-muted">Pick any that work. None picked means any type.</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {HOME_TYPES.map(([k, label]) => {
                    const on = homeTypes.includes(k);
                    return (
                      <button key={k} type="button" aria-pressed={on} onClick={() => set("homeTypes", on ? homeTypes.filter((x) => x !== k) : [...homeTypes, k])} className={chip(on)}>
                        {label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <label className="block max-w-[12rem] text-xs text-ink-2">Living space, at least (sq ft)<input inputMode="numeric" value={a.sqftMin ?? ""} onChange={(e) => set("sqftMin", num(e.target.value))} className={inputCls} /></label>
              {a.budgetMin != null && a.budgetMax != null && a.budgetMin > a.budgetMax ? (
                <p className="text-sm text-concern" role="alert">The minimum price is higher than the maximum.</p>
              ) : null}
              <fieldset>
                <legend className="text-sm font-medium text-ink">New construction or an existing home?</legend>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(Object.keys(CONSTRUCTION_LABEL) as Construction[]).map((k) => (
                    <button key={k} type="button" aria-pressed={(a.construction ?? "either") === k} onClick={() => set("construction", k)} className={chip((a.construction ?? "either") === k)}>
                      {CONSTRUCTION_LABEL[k]}
                    </button>
                  ))}
                </div>
              </fieldset>
              {newBuildAsked ? (
                <fieldset className="rounded-lg border border-line p-3">
                  <legend className="px-1 text-sm font-medium text-ink">About new construction</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(NEW_BUILD_TIMING_LABEL) as (keyof typeof NEW_BUILD_TIMING_LABEL)[]).map((k) => (
                      <button key={k} type="button" aria-pressed={a.newBuild?.timing === k} onClick={() => set("newBuild", { ...nb, timing: k })} className={chip(a.newBuild?.timing === k)}>
                        {NEW_BUILD_TIMING_LABEL[k]}
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="text-xs text-ink-2">Builder or community you like (optional)<input value={nb.builderOrCommunity} maxLength={120} onChange={(e) => set("newBuild", { ...nb, builderOrCommunity: e.target.value })} className={inputCls} /></label>
                    <label className="text-xs text-ink-2">Need it ready by (optional)<input value={nb.targetDate} maxLength={40} placeholder="e.g. August 2027" onChange={(e) => set("newBuild", { ...nb, targetDate: e.target.value })} className={inputCls} /></label>
                  </div>
                  <p className="mt-2 text-xs text-muted">Noted for your agent. Builder timelines are never treated as guaranteed.</p>
                </fieldset>
              ) : null}
              <fieldset>
                <legend className="text-sm font-medium text-ink">When are you hoping to move?</legend>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(Object.keys(TIMEFRAME_LABEL) as (keyof typeof TIMEFRAME_LABEL)[]).map((k) => (
                    <button key={k} type="button" aria-pressed={a.timeframe === k} onClick={() => set("timeframe", k)} className={chip(a.timeframe === k)}>
                      {TIMEFRAME_LABEL[k]}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>
          ) : step === S.layout ? (
            <div className="divide-y divide-line-2">
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-sm text-ink">How many floors?</span>
                <div role="radiogroup" aria-label="How many floors" className="flex flex-wrap gap-1">
                  {([["one", "One story (ranch)"], ["two_plus", "Two or more"], ["either", "Either"]] as const).map(([k, label]) => (
                    <button key={k} type="button" role="radio" aria-checked={(a.stories ?? "either") === k} onClick={() => set("stories", k)} className={chip((a.stories ?? "either") === k)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {a.stories === "one" ? (
                <p className="py-2.5 text-sm text-ink-2">On a one-story home every bedroom is on the main level, so we&apos;ll skip the bedroom-level questions.</p>
              ) : (
                <>
                  <NeedRow label="Primary bedroom on the main (entry) level" value={a.primaryOnMain} onChange={(n) => set("primaryOnMain" as NeedKey, n)} />
                  <NeedRow label="A guest or second bedroom on the main level" value={a.guestOnMain} onChange={(n) => set("guestOnMain" as NeedKey, n)} />
                  {a.primaryOnMain !== "no" && a.guestOnMain !== "no" ? (
                    <p className="py-2 text-xs text-muted">That means at least 2 bedrooms on the main level: the primary plus one more.</p>
                  ) : null}
                  <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="text-sm text-ink">Bedrooms on the main level, at least</span>
                    <div role="radiogroup" aria-label="Bedrooms on the main level, at least" className="flex flex-wrap gap-1">
                      {([null, 1, 2, 3, 4] as const).map((n) => (
                        <button key={String(n)} type="button" role="radio" aria-checked={(a.mainBedsMin ?? null) === n} onClick={() => set("mainBedsMin", n)} className={chip((a.mainBedsMin ?? null) === n)}>
                          {n == null ? "Doesn't matter" : n === 4 ? "4+" : n}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="pb-2 text-xs text-muted">Helpful for parents, grandparents or guests who&apos;d rather not use stairs. A number here is a must-have.</p>
                </>
              )}
              <NeedRow label="Step-free way into the home" value={a.stepFree} onChange={(n) => set("stepFree" as NeedKey, n)} />
              <NeedRow label="Office or study on the main level" value={a.office} onChange={(n) => set("office" as NeedKey, n)} unsure={unsure("Office on the main level")} />
              <NeedRow label="A full bathroom on the main level" value={a.fullBathMain ?? "no"} onChange={(n) => set("fullBathMain", n)} unsure={unsure("Full bath on the main level")} />
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-sm text-ink">Basement</span>
                <div role="radiogroup" aria-label="Basement" className="flex flex-wrap gap-1">
                  {([["required", "Must have"], ["preferred", "Nice to have"], ["no", "Doesn't matter"], ["avoid", "Rather not"]] as const).map(([k, label]) => (
                    <button key={k} type="button" role="radio" aria-checked={(a.basement ?? "no") === k} onClick={() => set("basement", k)} className={chip((a.basement ?? "no") === k)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : step === S.inside ? (
            <div>
              <p className="text-sm text-ink-2">Listings don&apos;t record these reliably yet, so we save them for your agent instead of filtering. A home is never shown as having one unless someone confirms it.</p>
              <div className="mt-2 divide-y divide-line-2">
                {(Object.entries(WISHLIST.inside) as [WishKey, string][]).map(([k, label]) => (
                  <NeedRow key={k} label={label} value={wishNeed(k)} onChange={(n) => setWish(k, n)} />
                ))}
              </div>
              <p className="mt-5 text-sm font-medium text-ink">Family &amp; multigenerational living</p>
              <div className="divide-y divide-line-2">
                {(Object.entries(WISHLIST.family) as [WishKey, string][]).map(([k, label]) => (
                  <NeedRow key={k} label={label} value={wishNeed(k)} onChange={(n) => setWish(k, n)} />
                ))}
              </div>
            </div>
          ) : step === S.outside ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-xs text-ink-2">Garage spaces (min)<input inputMode="numeric" value={a.garageMin ?? ""} onChange={(e) => set("garageMin", num(e.target.value))} className="mt-1 block w-28 rounded-lg border border-line bg-surface px-2.5 py-2 text-sm" /></label>
                {a.garageMin ? (
                  <div role="radiogroup" aria-label="How firm is the garage minimum" className="flex flex-wrap gap-1">
                    {(["required", "preferred"] as Need[]).map((n) => (
                      <button key={n} type="button" role="radio" aria-checked={(a.garageNeed ?? "required") === n} onClick={() => set("garageNeed", n)} className={chip((a.garageNeed ?? "required") === n)}>
                        {NEED_LABEL[n]}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <fieldset>
                <legend className="text-sm font-medium text-ink">Private pool</legend>
                <p className="text-xs text-muted">A community pool is a separate thing and isn&apos;t affected.</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(["want", "either", "avoid", "never"] as const).map((p) => (
                    <button key={p} type="button" aria-pressed={a.pool === p} onClick={() => set("pool", p)} className={chip(a.pool === p)}>
                      {p === "want" ? "Would like one" : p === "either" ? "Doesn't matter" : p === "avoid" ? "Rather not" : "Must not have"}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="text-sm font-medium text-ink">Community pool</legend>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(["want", "either"] as const).map((p) => (
                    <button key={p} type="button" aria-pressed={(a.communityPool ?? "either") === p} onClick={() => set("communityPool", p)} className={chip((a.communityPool ?? "either") === p)}>
                      {p === "want" ? "Would like one" : "Doesn't matter"}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-xs text-ink-2">Lot size, at least (acres)<input inputMode="decimal" value={a.lotMinAcres ?? ""} onChange={(e) => set("lotMinAcres", num(e.target.value))} className="mt-1 block w-28 rounded-lg border border-line bg-surface px-2.5 py-2 text-sm" /></label>
                {a.lotMinAcres ? (
                  <div role="radiogroup" aria-label="How firm is the lot size" className="flex flex-wrap gap-1">
                    {(["required", "preferred"] as Need[]).map((n) => (
                      <button key={n} type="button" role="radio" aria-checked={(a.lotNeed ?? "required") === n} onClick={() => set("lotNeed", n)} className={chip((a.lotNeed ?? "required") === n)}>
                        {NEED_LABEL[n]}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <fieldset>
                <legend className="text-sm font-medium text-ink">HOA (homeowners association)</legend>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {([["any", "Doesn't matter"], ["none", "No HOA"], ["max", "OK up to a monthly amount"]] as const).map(([k, label]) => (
                    <button key={k} type="button" aria-pressed={(a.hoa ?? "any") === k} onClick={() => set("hoa", k)} className={chip((a.hoa ?? "any") === k)}>
                      {label}
                    </button>
                  ))}
                  {a.hoa === "max" ? (
                    <input inputMode="numeric" aria-label="Most HOA per month ($)" placeholder="$ / month" value={a.hoaMax ?? ""} onChange={(e) => set("hoaMax", num(e.target.value))} className="w-28 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm" />
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-muted">Homes with unknown HOA dues show as &ldquo;needs checking&rdquo;.</p>
              </fieldset>
              <div>
                <p className="text-sm font-medium text-ink">Outdoor wishlist</p>
                <p className="text-xs text-muted">Saved for your agent to confirm; not checked automatically yet.</p>
                <div className="divide-y divide-line-2">
                  {(Object.entries(WISHLIST.outside) as [WishKey, string][]).map(([k, label]) => (
                    <NeedRow key={k} label={label} value={wishNeed(k)} onChange={(n) => setWish(k, n)} />
                  ))}
                </div>
              </div>
            </div>
          ) : step === S.commute ? (
            <div className="space-y-4">
              <p className="text-sm text-ink-2">Places you&apos;ll travel to often: work, school, family. Up to 3.</p>
              {commutes.map((c, i) => (
                <div key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-[1fr_7rem_8rem_auto] sm:items-end">
                  <label className="text-xs text-ink-2">Place<input value={c.place} maxLength={120} placeholder="e.g. RTP, NC State, an address" onChange={(e) => setCommute(i, { place: e.target.value })} className={inputCls} /></label>
                  <label className="text-xs text-ink-2">Up to (min)<input inputMode="numeric" value={c.maxMinutes ?? ""} onChange={(e) => setCommute(i, { maxMinutes: num(e.target.value) })} className={inputCls} /></label>
                  <label className="text-xs text-ink-2">By
                    <select value={c.mode} onChange={(e) => setCommute(i, { mode: e.target.value as Commute["mode"] })} className={inputCls}>
                      {(Object.keys(COMMUTE_MODE_LABEL) as Commute["mode"][]).map((m) => <option key={m} value={m}>{COMMUTE_MODE_LABEL[m]}</option>)}
                    </select>
                  </label>
                  <Button variant="ghost" onClick={() => set("commutes", commutes.filter((_, j) => j !== i))}>Remove</Button>
                </div>
              ))}
              {commutes.length < 3 ? (
                <Button variant="secondary" onClick={() => set("commutes", [...commutes, { place: "", maxMinutes: null, mode: "drive" }])}>Add a place</Button>
              ) : null}
              <p className="text-xs text-muted">Saved for your agent. We don&apos;t calculate real travel times yet, so commutes never hide a home.</p>
            </div>
          ) : step === S.orientation ? (
            <div className="space-y-5">
              <fieldset>
                <legend className="text-sm font-medium text-ink">Which way should the home face?</legend>
                <p className="text-xs text-muted">The direction the front of the house faces. Pick any that work, or leave it if it doesn&apos;t matter.</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {CARDINALS.map((c: Cardinal8) => {
                    const on = facing.values.includes(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        aria-pressed={on}
                        onClick={() => {
                          const values = on ? facing.values.filter((x) => x !== c) : [...facing.values, c];
                          set("facing", { values, need: values.length && facing.need === "no" ? "preferred" : values.length ? facing.need : "no" });
                        }}
                        className={chip(on)}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
                {facing.values.length ? (
                  <div role="radiogroup" aria-label="How important is facing" className="mt-3 flex flex-wrap gap-1">
                    {(["required", "preferred"] as Need[]).map((n) => (
                      <button key={n} type="button" role="radio" aria-checked={facing.need === n} onClick={() => set("facing", { ...facing, need: n })} className={chip(facing.need === n)}>
                        {NEED_LABEL[n]}
                      </button>
                    ))}
                  </div>
                ) : null}
                <p className="mt-2 text-xs text-muted">Homes where facing isn&apos;t confirmed yet are shown as &ldquo;needs checking&rdquo;, never as a confirmed match.</p>
              </fieldset>
              <div className="rounded-lg border border-line p-3">
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input type="checkbox" checked={a.vastu.enabled} onChange={(e) => set("vastu", { ...a.vastu, enabled: e.target.checked })} />
                  Also show Vastu insights
                </label>
                <p className="mt-1 text-xs text-muted">Optional. A traditional architectural framework; not a scientific or financial guarantee. Turning it off doesn&apos;t change your facing choice above.</p>
                {a.vastu.enabled ? (
                  <div className="mt-3">
                    <p className="text-sm text-ink">Main door direction</p>
                    <p className="text-xs text-muted">Which way the main entrance door faces, which can differ from the front of the house.</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {CARDINALS.map((c: Cardinal8) => {
                        const on = entrance.values.includes(c);
                        return (
                          <button key={c} type="button" aria-pressed={on} onClick={() => {
                            const values = on ? entrance.values.filter((x) => x !== c) : [...entrance.values, c];
                            set("entrance", { values, need: values.length ? (entrance.need === "no" ? "preferred" : entrance.need) : "no" });
                          }} className={chip(on)}>
                            {c}
                          </button>
                        );
                      })}
                    </div>
                    {entrance.values.length ? (
                      <div role="radiogroup" aria-label="How important is the door direction" className="mt-2 flex flex-wrap gap-1">
                        {(["required", "preferred"] as Need[]).map((n) => (
                          <button key={n} type="button" role="radio" aria-checked={entrance.need === n} onClick={() => set("entrance", { ...entrance, need: n })} className={chip(entrance.need === n)}>
                            {NEED_LABEL[n]}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ) : step === S.kind ? (
            <div className="space-y-5">
              <fieldset>
                <legend className="text-sm font-medium text-ink">What kinds of homes are you open to?</legend>
                <p className="text-xs text-muted">Pick any. This groups your results; it never relaxes a must-have.</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {([
                    ["ready", "Ready", "Already fits what you need today."],
                    ["renovation", "Renovation Potential", "Good bones; you'd update or change some things."],
                    ["custom", "Custom Build", "Lots and builder plans you'd configure."],
                  ] as const).map(([k, title, body]) => {
                    const on = paths[k];
                    return (
                      <button key={k} type="button" aria-pressed={on} onClick={() => set("paths", { ...paths, [k]: !on })} className={`rounded-lg border p-3 text-left ${on ? "border-forest bg-sage-soft" : "border-line hover:bg-surface-2"}`}>
                        <span className="block text-sm font-semibold text-ink">{title}</span>
                        <span className="block text-xs text-ink-2">{body}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              {paths.renovation ? (
                <fieldset>
                  <legend className="text-sm font-medium text-ink">The most work you&apos;d take on</legend>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(Object.keys(RENOVATION_SCOPE_LABEL) as (keyof typeof RENOVATION_SCOPE_LABEL)[]).map((k) => (
                      <button key={k} type="button" aria-pressed={paths.renovationScope === k} onClick={() => set("paths", { ...paths, renovationScope: k })} className={chip(paths.renovationScope === k)}>
                        {RENOVATION_SCOPE_LABEL[k]}
                      </button>
                    ))}
                    <button type="button" aria-pressed={paths.renovationScope === null} onClick={() => set("paths", { ...paths, renovationScope: null })} className={chip(paths.renovationScope === null)}>
                      Not sure yet
                    </button>
                  </div>
                </fieldset>
              ) : null}
            </div>
          ) : (
            <div>
              {issues.length ? (
                <div className="mb-4 space-y-2" role="alert">
                  {issues.map((i) => (
                    <p key={i.message} className={`rounded-lg px-3 py-2 text-sm ${i.level === "error" ? "bg-fail-soft text-fail" : "bg-review-soft text-review"}`}>
                      {i.level === "error" ? "Please fix: " : "Check: "}
                      {i.message}
                    </p>
                  ))}
                </div>
              ) : null}
              <p className="text-sm font-medium text-ink">Here&apos;s what we heard</p>
              {recap.length ? (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-2">{recap.map((r) => <li key={r}>{r}</li>)}</ul>
              ) : (
                <p className="mt-2 text-sm text-muted">Nothing set yet, so every home would match.</p>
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
              <p className="mt-3 text-xs text-muted">Please check this is right. Nothing is saved until you confirm.</p>
            </div>
          )}
        </CardBody>
      </Card>
      <div className="mt-4 flex justify-between">
        <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>Back</Button>
        {step < STEPS.length - 1 ? (
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => skip(false)}>Skip for now</Button>
            <Button onClick={next}>Next</Button>
          </div>
        ) : (
          <Button
            onClick={save}
            disabled={blocking || (agent && clientTarget === "new" && !clientName.trim()) || (a.budgetMin != null && a.budgetMax != null && a.budgetMin > a.budgetMax)}
          >
            Looks right, save
          </Button>
        )}
      </div>
    </div>
  );
}


/**
 * Optional "describe it in your own words". Parsed by Revasa's deterministic
 * rules (no AI model is configured, so none is claimed). Ambiguous phrases get a
 * question; nothing changes until the buyer presses "Fill in the questions".
 */
function DescribeIt({ onApply }: { onApply: (patch: Partial<IntakeAnswers>) => void }) {
  const [text, setText] = React.useState("");
  const [rules, setRules] = React.useState<SearchCriteria | null>(null);
  const [asks, setAsks] = React.useState<Clarification[]>([]);
  const [done, setDone] = React.useState<string[] | null>(null);
  const preview = rules ? prefillFromCriteria(rules) : null;
  return (
    <div className="rounded-lg border border-line bg-surface-2 p-3" data-describe-it>
      <label className="block text-sm font-medium text-ink" htmlFor="describe-it">
        Prefer to describe it? <span className="font-normal text-muted">(optional)</span>
      </label>
      <textarea
        id="describe-it"
        rows={2}
        value={text}
        onChange={(e) => { setText(e.target.value); setRules(null); setDone(null); }}
        placeholder="e.g. Cary or Apex under $850k, primary bedroom downstairs, 3-car garage, no private pool"
        className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-sm"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={text.trim().length < 3}
          onClick={() => {
            const r = parseSearchText(text, `intake${Date.now().toString(36)}`);
            setRules(r.criteria);
            setAsks(r.clarifications);
            setDone(null);
          }}
        >
          Read this
        </Button>
        <span className="text-xs text-muted">Read by fixed rules, not AI. You&apos;ll review every answer.</span>
      </div>
      {preview ? (
        <div className="mt-3 text-sm" data-describe-preview>
          {preview.filled.length ? (
            <ul className="list-disc pl-5 text-ink">{preview.filled.map((f) => <li key={f}>{f}</li>)}</ul>
          ) : (
            <p className="text-ink-2">Nothing here matched a question. Use the questions below instead.</p>
          )}
          {asks.map((q) => (
            <div key={q.id} className="mt-2 rounded-sm border border-line bg-surface p-2">
              <p className="text-ink">{q.question}</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {q.options.map((o) => (
                  <button
                    key={o.label}
                    type="button"
                    className="min-h-9 rounded-pill border border-line px-3 text-xs text-ink-2 hover:border-line-strong"
                    onClick={() => {
                      setRules((c) => (c ? applyClarification(c, o.apply) : c));
                      setAsks((xs) => xs.filter((x) => x.id !== q.id));
                    }}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {preview.filled.length ? (
            <Button
              size="sm"
              className="mt-2"
              onClick={() => {
                onApply(preview.patch);
                setDone(preview.filled);
              }}
            >
              Fill in the questions
            </Button>
          ) : null}
          {done ? <p className="mt-2 text-xs text-confirmed" role="status">Filled {done.length} answer{done.length === 1 ? "" : "s"}. Check each step before saving.</p> : null}
        </div>
      ) : null}
    </div>
  );
}
