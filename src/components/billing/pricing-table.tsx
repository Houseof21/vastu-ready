"use client";

import * as React from "react";
import { Check, Minus, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Card, CardBody, Badge } from "@/components/ui/primitives";
import { Button, ButtonLink } from "@/components/ui/button";
import { FREE_PLAN, OFFERED_PLANS, monthlyTotal, type PlanDef } from "@/config/plans";
import { FEATURE_LABEL, SEAT_RULES, isActiveStatus, normalizeSeats, type Feature, type PaidPlanId } from "@/domain/billing";
import { useBilling, goToStripe } from "./use-billing";

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

export function PricingTable() {
  const params = useSearchParams();
  const { data } = useBilling();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [seats, setSeats] = React.useState<Record<string, number>>({ brokerage: 10 });
  const feature = params.get("feature") as Feature | null;
  const canceled = params.get("billing") === "canceled";

  async function choose(plan: PaidPlanId) {
    setError(null);
    setBusy(plan);
    const err = await goToStripe("/api/billing/checkout", { plan, ...(SEAT_RULES[plan].perSeat ? { seats: seats[plan] } : {}) });
    if (err) setError(err);
    setBusy(null);
  }

  const featurePlans = feature ? OFFERED_PLANS.filter((p) => p.features.includes(feature)).map((p) => p.name) : [];

  return (
    <div className="mt-8">
      {feature && FEATURE_LABEL[feature] ? (
        <p className="mx-auto mb-6 max-w-xl rounded-lg border border-line bg-surface-2 px-4 py-3 text-center text-sm text-ink-2">
          <span className="font-semibold text-ink">{FEATURE_LABEL[feature]}</span> is included in {featurePlans.length > 1 ? `${featurePlans.slice(0, -1).join(", ")} and ${featurePlans[featurePlans.length - 1]}` : featurePlans[0]}.
        </p>
      ) : null}
      {canceled ? <p className="mb-6 text-center text-sm text-ink-2">Checkout canceled. You weren&apos;t charged.</p> : null}
      {data && !data.configured ? (
        <p className="mx-auto mb-6 max-w-xl rounded-lg border border-line bg-surface-2 px-4 py-3 text-center text-sm text-ink-2">
          Demo mode: payments aren&apos;t switched on yet, so every feature is open to try.
        </p>
      ) : null}
      {data?.viaTeam ? (
        <p className="mx-auto mb-6 max-w-xl rounded-lg border border-line bg-surface-2 px-4 py-3 text-center text-sm text-ink-2">
          Your team&apos;s plan covers you. You don&apos;t need a plan of your own.
        </p>
      ) : null}
      {error ? <p className="mb-6 text-center text-sm text-concern" role="alert">{error}</p> : null}

      <div className="grid gap-5 md:grid-cols-3">
        {OFFERED_PLANS.map((p) => (
          <PlanCard
            key={p.id}
            plan={p}
            seats={seats[p.id] ?? 1}
            onSeats={(n) => setSeats((s) => ({ ...s, [p.id]: normalizeSeats(p.id as PaidPlanId, n) }))}
            busy={busy}
            data={data}
            onChoose={() => choose(p.id as PaidPlanId)}
            onManage={() => goToStripe("/api/billing/portal").then(setError)}
          />
        ))}
      </div>

      <Card className="mt-5">
        <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">{FREE_PLAN.name} for buyers</h2>
            <p className="text-sm text-ink-2">{FREE_PLAN.highlights.join(" · ")}</p>
          </div>
          <ButtonLink href="/feed" variant="secondary" className="shrink-0">Start browsing</ButtonLink>
        </CardBody>
      </Card>

      <p className="mt-6 text-center text-xs text-muted">
        {data?.trialDays ? `${data.trialDays}-day free trial on your first plan. ` : ""}Secure checkout by Stripe. Change
        plans or seats anytime; changes are prorated. Cancel anytime from Settings.
      </p>
    </div>
  );
}

function PlanCard({
  plan: p,
  seats,
  onSeats,
  busy,
  data,
  onChoose,
  onManage,
}: {
  plan: PlanDef;
  seats: number;
  onSeats: (n: number) => void;
  busy: string | null;
  data: ReturnType<typeof useBilling>["data"];
  onChoose: () => void;
  onManage: () => void;
}) {
  const current = !!data && !data.viaTeam && data.plan === p.id && data.status != null;
  const total = monthlyTotal(p, seats);
  return (
    <Card className={p.id === "pro" ? "border-forest" : undefined}>
      <CardBody className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-semibold text-ink">{p.name}</h2>
          {current ? <Badge tone="forest">Current plan</Badge> : p.id === "pro" ? <Badge tone="gold">Recommended</Badge> : null}
        </div>
        <p className="mt-1 text-sm text-ink-2">{p.audience}</p>
        <p className="mt-4 font-display text-4xl font-semibold text-ink">
          {usd(p.monthlyPrice)}
          <span className="text-base font-normal text-muted">{p.perSeat ? "/seat/mo" : "/mo"}</span>
          {p.tiers ? <span className="block text-sm font-normal text-ink-2">Less per seat as you grow</span> : null}
        </p>
        {p.tiers ? (
          <table className="mt-3 w-full text-sm">
            <caption className="sr-only">Brokerage price per seat by number of agents</caption>
            <thead>
              <tr className="text-left text-xs text-muted"><th scope="col" className="pb-1 font-normal">Agents</th><th scope="col" className="pb-1 text-right font-normal">Per seat / mo</th></tr>
            </thead>
            <tbody className="text-ink-2">
              {p.tiers.map((t) => (
                <tr key={t.from} className="border-t border-line-2"><td className="py-1">{t.from}–{t.upTo}</td><td className="py-1 text-right tabular-nums">{usd(t.perSeat)}</td></tr>
              ))}
              <tr className="border-t border-line-2"><td className="py-1">101+</td><td className="py-1 text-right">Custom quote</td></tr>
            </tbody>
          </table>
        ) : null}
        {p.perSeat ? (
          <div className="mt-3">
            <div className="flex items-center gap-2">
              <span className="text-sm text-ink-2" id={`${p.id}-seats`}>Seats</span>
              <div className="flex items-center rounded-lg border border-line" role="group" aria-labelledby={`${p.id}-seats`}>
                <button type="button" className="p-1.5 text-ink-2 hover:text-ink disabled:opacity-40" aria-label={`Fewer ${p.name} seats`} disabled={seats <= p.minSeats} onClick={() => onSeats(seats - 1)}>
                  <Minus size={14} />
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={p.minSeats}
                  max={SEAT_RULES[p.id as PaidPlanId].maxSeats}
                  value={seats}
                  onChange={(e) => onSeats(Number.parseInt(e.target.value, 10))}
                  aria-label={`${p.name} seats`}
                  className="w-14 border-x border-line bg-surface py-1 text-center text-sm text-ink"
                />
                <button type="button" className="p-1.5 text-ink-2 hover:text-ink disabled:opacity-40" aria-label={`More ${p.name} seats`} disabled={seats >= SEAT_RULES[p.id as PaidPlanId].maxSeats} onClick={() => onSeats(seats + 1)}>
                  <Plus size={14} />
                </button>
              </div>
            </div>
            <p className="mt-1 text-xs text-ink-2">
              {total == null ? "More than 100 agents: contact us for a custom quote." : <>{seats} {seats === 1 ? "seat" : "seats"} · <span className="font-semibold text-ink">{usd(total)}/mo</span> total</>}
            </p>
            {p.tiers ? <p className="mt-1 text-xs text-muted">Each seat is priced in its own band, so adding an agent never lowers or jumps the bill.</p> : null}
          </div>
        ) : null}
        <ul className="mt-4 flex-1 space-y-2 text-sm text-ink-2">
          {p.highlights.map((h) => (
            <li key={h} className="flex gap-2">
              <Check size={16} className="mt-0.5 shrink-0 text-forest" aria-hidden /> {h}
            </li>
          ))}
        </ul>
        <div className="mt-6">
          {!data?.configured ? (
            <Button variant="secondary" className="w-full" disabled>Available at launch</Button>
          ) : !data.signedIn ? (
            <ButtonLink href={`/sign-up?next=${encodeURIComponent("/pricing")}`} className="w-full">Create account</ButtonLink>
          ) : current ? (
            <Button variant="secondary" className="w-full" onClick={onManage}>Manage billing</Button>
          ) : (
            <Button className="w-full" disabled={busy != null} onClick={onChoose}>
              {busy === p.id ? "Opening checkout…" : isActiveStatus(data.status) && data.hasBillingAccount && !data.viaTeam ? `Switch to ${p.name}` : data.trialDays && !data.hasBillingAccount ? "Start free trial" : `Choose ${p.name}`}
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
