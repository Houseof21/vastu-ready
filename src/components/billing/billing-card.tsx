"use client";

import * as React from "react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { Button, ButtonLink } from "@/components/ui/button";
import { planDef } from "@/config/plans";
import { useBilling, goToStripe } from "./use-billing";

/** Settings → Plan & billing. */
export function BillingCard() {
  const { data, loading } = useBilling();
  const [error, setError] = React.useState<string | null>(null);
  if (loading) return null;

  return (
    <Card>
      <CardBody>
        <Eyebrow>Plan &amp; billing</Eyebrow>
        {!data?.configured ? (
          <p className="mt-1 text-sm text-ink-2">
            Demo mode — payments aren&apos;t switched on, so every feature is open. Plans go live once Stripe and accounts
            are configured. <a href="/pricing" className="font-medium text-forest hover:underline">See plans</a>
          </p>
        ) : !data.signedIn ? (
          <p className="mt-1 text-sm text-ink-2">Sign in to see your plan.</p>
        ) : (
          <>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="font-display text-xl font-semibold text-ink">{planDef(data.plan).name}</span>
              {data.status ? <Badge tone={data.status === "past_due" ? "caution" : "forest"}>{data.status.replace("_", " ")}</Badge> : null}
            </div>
            {data.currentPeriodEnd ? (
              <p className="mt-1 text-sm text-ink-2">
                {data.cancelAtPeriodEnd ? "Ends" : data.status === "trialing" ? "Trial ends" : "Renews"}{" "}
                {new Date(data.currentPeriodEnd).toLocaleDateString()}
              </p>
            ) : null}
            <div className="mt-3 flex gap-2">
              {data.hasBillingAccount ? (
                <Button size="sm" variant="secondary" onClick={() => goToStripe("/api/billing/portal").then(setError)}>
                  Manage billing
                </Button>
              ) : null}
              {data.plan === "free" ? <ButtonLink size="sm" href="/pricing">See plans</ButtonLink> : null}
            </div>
            {error ? <p className="mt-2 text-sm text-concern">{error}</p> : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
