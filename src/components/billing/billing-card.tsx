"use client";

import * as React from "react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { Button, ButtonLink } from "@/components/ui/button";
import { planDef } from "@/config/plans";
import { brokerageMonthly } from "@/domain/billing";
import { SEAT_RULES, isSeatPlan, type PaidPlanId } from "@/domain/billing";
import { useBilling, goToStripe, changeSeats } from "./use-billing";

/** Settings → Plan & billing. */
export function BillingCard() {
  const { data, loading, reload } = useBilling();
  const [error, setError] = React.useState<string | null>(null);
  const [seatDraft, setSeatDraft] = React.useState<number | null>(null);
  const [saving, setSaving] = React.useState(false);
  if (loading) return null;

  return (
    <Card>
      <CardBody>
        <Eyebrow>Plan &amp; billing</Eyebrow>
        {!data?.configured ? (
          <p className="mt-1 text-sm text-ink-2">
            Demo mode — payments aren&apos;t switched on, so every feature is open. Plans go live once Stripe and accounts
            are configured. <a href="/pricing" className="font-medium text-forest underline underline-offset-2">See plans</a>
          </p>
        ) : !data.signedIn ? (
          <p className="mt-1 text-sm text-ink-2">Sign in to see your plan.</p>
        ) : (
          <>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="font-display text-xl font-semibold text-ink">{planDef(data.plan).name}</span>
              {data.status ? <Badge tone={data.status === "past_due" ? "caution" : "forest"}>{data.status.replace("_", " ")}</Badge> : null}
            </div>
            {data.viaTeam ? <p className="mt-1 text-sm text-ink-2">Covered by your team&apos;s plan.</p> : null}
            {data.activeClientLimit ? (
              <p className="mt-1 text-sm text-ink-2">
                Includes up to {data.activeClientLimit} active clients. Closed and archived clients don&apos;t count.
              </p>
            ) : null}
            {!data.viaTeam && isSeatPlan(data.plan) ? (
              <div className="mt-3 rounded-lg border border-line p-3">
                <p className="text-sm text-ink">
                  {data.seats} seats{data.paysForTeam ? " applied to your team" : ""}
                </p>
                {!data.paysForTeam ? (
                  <p className="text-xs text-ink-2">Create your team in Team settings below and your paid seats apply to it automatically.</p>
                ) : null}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={SEAT_RULES[data.plan as PaidPlanId].minSeats}
                    max={SEAT_RULES[data.plan as PaidPlanId].maxSeats}
                    value={seatDraft ?? data.seats}
                    onChange={(e) => setSeatDraft(Number.parseInt(e.target.value, 10))}
                    aria-label="Seats"
                    className="w-20 rounded-lg border border-line bg-surface px-2 py-1 text-sm"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={saving || seatDraft == null || seatDraft === data.seats}
                    onClick={async () => {
                      setSaving(true);
                      const err = await changeSeats(seatDraft ?? data.seats);
                      setSaving(false);
                      setError(err ?? "Seat change sent to Stripe. It shows here once Stripe confirms it, usually within a minute.");
                      if (!err) {
                        setSeatDraft(null);
                        setTimeout(reload, 4000);
                      }
                    }}
                  >
                    {saving ? "Updating…" : "Update seats"}
                  </Button>
                </div>
                {data.plan === "brokerage" && seatDraft && seatDraft >= 1 && seatDraft <= 100 ? (
                  <p className="mt-1 text-xs text-ink-2">{seatDraft} seats = {"$"}{(brokerageMonthly(seatDraft) ?? 0).toLocaleString("en-US")}/mo</p>
                ) : null}
                <p className="mt-1 text-xs text-muted">Changes are prorated on your next invoice.</p>
              </div>
            ) : null}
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
              {data.plan === "free" || data.plan === "starter" ? (
                <ButtonLink size="sm" href="/pricing">{data.plan === "free" ? "See plans" : "Upgrade"}</ButtonLink>
              ) : null}
            </div>
            {error ? <p className="mt-2 text-sm text-ink-2" role="status">{error}</p> : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
