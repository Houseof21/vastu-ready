"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Card, CardBody, Badge } from "@/components/ui/primitives";
import { Button, ButtonLink } from "@/components/ui/button";
import { PLANS } from "@/config/plans";
import { FEATURE_LABEL, type Feature } from "@/domain/billing";
import { useBilling, goToStripe } from "./use-billing";

export function PricingTable() {
  const params = useSearchParams();
  const { data } = useBilling();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const feature = params.get("feature") as Feature | null;
  const canceled = params.get("billing") === "canceled";

  async function choose(plan: "pro" | "team") {
    setError(null);
    setBusy(plan);
    const err = await goToStripe("/api/billing/checkout", { plan });
    if (err) setError(err);
    setBusy(null);
  }

  return (
    <div className="mt-8">
      {feature && FEATURE_LABEL[feature] ? (
        <p className="mx-auto mb-6 max-w-xl rounded-lg border border-line bg-surface-2 px-4 py-3 text-center text-sm text-ink-2">
          <span className="font-semibold text-ink">{FEATURE_LABEL[feature]}</span> is part of the Agent and Team plans.
        </p>
      ) : null}
      {canceled ? <p className="mb-6 text-center text-sm text-ink-2">Checkout canceled — you weren&apos;t charged.</p> : null}
      {data && !data.configured ? (
        <p className="mx-auto mb-6 max-w-xl rounded-lg border border-line bg-surface-2 px-4 py-3 text-center text-sm text-ink-2">
          Demo mode: payments aren&apos;t switched on yet, so every feature is open to try.
        </p>
      ) : null}
      {error ? <p className="mb-6 text-center text-sm text-concern">{error}</p> : null}

      <div className="grid gap-5 md:grid-cols-3">
        {PLANS.map((p) => {
          const current = data?.plan === p.id && (p.id === "free" || data?.status != null);
          return (
            <Card key={p.id} className={p.id === "pro" ? "border-forest" : undefined}>
              <CardBody className="flex h-full flex-col">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-2xl font-semibold text-ink">{p.name}</h2>
                  {current ? <Badge tone="forest">Current plan</Badge> : p.id === "pro" ? <Badge tone="gold">Most popular</Badge> : null}
                </div>
                <p className="mt-1 text-sm text-ink-2">{p.audience}</p>
                <p className="mt-4 font-display text-4xl font-semibold text-ink">
                  ${p.monthlyPrice}
                  <span className="text-base font-normal text-muted">/mo</span>
                </p>
                <ul className="mt-4 flex-1 space-y-2 text-sm text-ink-2">
                  {p.highlights.map((h) => (
                    <li key={h} className="flex gap-2">
                      <Check size={16} className="mt-0.5 shrink-0 text-forest" aria-hidden /> {h}
                    </li>
                  ))}
                </ul>
                <div className="mt-6">
                  {p.id === "free" ? (
                    <ButtonLink href="/feed" variant="secondary" className="w-full">Start browsing</ButtonLink>
                  ) : !data?.configured ? (
                    <Button variant="secondary" className="w-full" disabled>Available at launch</Button>
                  ) : !data.signedIn ? (
                    <ButtonLink href={`/sign-up?next=${encodeURIComponent("/pricing")}`} className="w-full">Create account</ButtonLink>
                  ) : current ? (
                    <Button variant="secondary" className="w-full" onClick={() => goToStripe("/api/billing/portal").then(setError)}>
                      Manage billing
                    </Button>
                  ) : (
                    <Button className="w-full" disabled={busy != null} onClick={() => choose(p.id as "pro" | "team")}>
                      {busy === p.id ? "Opening checkout…" : data.hasBillingAccount ? `Switch to ${p.name}` : "Start free trial"}
                    </Button>
                  )}
                </div>
              </CardBody>
            </Card>
          );
        })}
      </div>
      <p className="mt-6 text-center text-xs text-muted">Secure checkout by Stripe. Cancel anytime from Settings.</p>
    </div>
  );
}
