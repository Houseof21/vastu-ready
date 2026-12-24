import { describe, it, expect } from "vitest";
import {
  billingConfigured,
  billingEnforced,
  effectivePlan,
  featureForPath,
  gateRedirect,
  hasFeature,
  isActiveStatus,
  planForPrice,
  type SubscriptionRecord,
} from "@/domain/billing";

const NOW = Date.UTC(2026, 11, 17);
const sub = (o: Partial<SubscriptionRecord> = {}): SubscriptionRecord => ({
  plan: "pro",
  status: "active",
  currentPeriodEnd: NOW + 86_400_000,
  cancelAtPeriodEnd: false,
  ...o,
});

describe("billing entitlements", () => {
  it("treats active, trialing and past_due as active", () => {
    expect(["active", "trialing", "past_due"].every(isActiveStatus)).toBe(true);
    expect(["canceled", "unpaid", "incomplete", "paused", "", null].some((s) => isActiveStatus(s as string))).toBe(false);
  });
  it("no subscription → free, no paid features", () => {
    expect(effectivePlan(null, NOW)).toBe("free");
    expect(hasFeature(null, "auto_match", NOW)).toBe(false);
  });
  it("active pro unlocks paid features", () => {
    expect(hasFeature(sub(), "auto_match", NOW)).toBe(true);
    expect(hasFeature(sub({ status: "trialing" }), "hot_sheet", NOW)).toBe(true);
  });
  it("canceled or lapsed period drops to free", () => {
    expect(effectivePlan(sub({ status: "canceled" }), NOW)).toBe("free");
    expect(effectivePlan(sub({ currentPeriodEnd: NOW - 1 }), NOW)).toBe("free");
  });
  it("cancel-at-period-end keeps access until the period ends", () => {
    expect(effectivePlan(sub({ cancelAtPeriodEnd: true }), NOW)).toBe("pro");
  });
});

describe("route gating", () => {
  it("maps gated prefixes (pages and API) and leaves free routes open", () => {
    expect(featureForPath("/clients")).toBe("client_portal");
    expect(featureForPath("/clients/abc")).toBe("client_portal");
    expect(featureForPath("/searches/1")).toBe("auto_match");
    expect(featureForPath("/api/mls/hot-sheet")).toBe("hot_sheet");
    expect(featureForPath("/feed")).toBeNull();
    expect(featureForPath("/clientsx")).toBeNull();
    expect(featureForPath("/analyze/address")).toBeNull();
  });
  it("redirects signed-out users to sign-in, signed-in to pricing", () => {
    expect(gateRedirect("/clients", "client_portal", false)).toBe("/sign-in?next=%2Fclients");
    expect(gateRedirect("/clients", "client_portal", true)).toBe("/pricing?feature=client_portal&next=%2Fclients");
  });
});

describe("billing configuration", () => {
  it("needs Stripe AND Supabase to be configured", () => {
    expect(billingConfigured({ stripeSecretKey: "sk_x", supabaseConfigured: false })).toBe(false);
    expect(billingConfigured({ stripeSecretKey: "", supabaseConfigured: true })).toBe(false);
    expect(billingConfigured({ stripeSecretKey: "sk_x", supabaseConfigured: true })).toBe(true);
  });
  it("BILLING_ENFORCED=false keeps routes open while billing is live", () => {
    expect(billingEnforced({ stripeSecretKey: "sk_x", supabaseConfigured: true })).toBe(true);
    expect(billingEnforced({ stripeSecretKey: "sk_x", supabaseConfigured: true, enforcedFlag: "false" })).toBe(false);
  });
  it("maps price ids to plans", () => {
    expect(planForPrice("price_a", { pro: "price_a", team: "price_b" })).toBe("pro");
    expect(planForPrice("price_b", { pro: "price_a", team: "price_b" })).toBe("team");
    expect(planForPrice("price_z", { pro: "price_a" })).toBeNull();
  });
});

import {
  activeClientLimit,
  bestPlan,
  normalizeSeats,
  seatChangeError,
  planFeatures,
  STARTER_ACTIVE_CLIENT_LIMIT,
} from "@/domain/billing";
import { OFFERED_PLANS, PAID_PLANS, monthlyTotal, planDef } from "@/config/plans";
import { brokerageMonthly, isPurchasable } from "@/domain/billing";

describe("pricing", () => {
  it("lists Starter $79, Pro $149, legacy Team $129/seat (5+), Brokerage from $109/seat (1+)", () => {
    expect(PAID_PLANS.map((p) => [p.id, p.monthlyPrice, p.perSeat, p.minSeats])).toEqual([
      ["starter", 79, false, 1],
      ["pro", 149, false, 1],
      ["team", 129, true, 5],
      ["brokerage", 109, true, 1],
    ]);
  });
  it("sells Starter, Pro and Brokerage; Team is retired for new customers but still known", () => {
    expect(OFFERED_PLANS.map((p) => p.id)).toEqual(["starter", "pro", "brokerage"]);
    expect(isPurchasable("team")).toBe(false);
    expect(planDef("team").name).toBe("Team");
  });
  it("prices brokerage seats graduated by band, smooth across every boundary", () => {
    const cases: [number, number][] = [[1, 109], [10, 1090], [11, 1189], [20, 2080], [21, 2169], [50, 4750], [51, 4829], [100, 8700]];
    for (const [n, total] of cases) expect(brokerageMonthly(n)).toBe(total);
    for (let n = 2; n <= 100; n++) expect(brokerageMonthly(n)! - brokerageMonthly(n - 1)!).toBeGreaterThan(0);
    expect(brokerageMonthly(101)).toBeNull();
    expect(monthlyTotal(planDef("brokerage"), 101)).toBeNull();
  });
  it("totals per-seat plans by seat count, never below the minimum", () => {
    expect(monthlyTotal(planDef("team"), 5)).toBe(645);
    expect(monthlyTotal(planDef("team"), 2)).toBe(645);
    expect(monthlyTotal(planDef("brokerage"), 40)).toBe(2080 + 20 * 89);
    expect(monthlyTotal(planDef("pro"), 9)).toBe(149);
  });
  it("Starter has core tools but not growth tools; Pro and up have everything", () => {
    expect(planFeatures("starter")).toContain("client_portal");
    expect(planFeatures("starter")).not.toContain("growth");
    for (const p of ["pro", "team", "brokerage"] as const) expect(planFeatures(p)).toContain("growth");
    expect(featureForPath("/growth")).toBe("growth");
    expect(featureForPath("/builders")).toBe("growth");
  });
  it("caps only Starter's active clients", () => {
    expect(activeClientLimit("starter")).toBe(STARTER_ACTIVE_CLIENT_LIMIT);
    expect(activeClientLimit("pro")).toBeNull();
    expect(activeClientLimit("team")).toBeNull();
  });
  it("clamps seat requests to the plan's range", () => {
    expect(normalizeSeats("team", 3)).toBe(5);
    expect(normalizeSeats("team", 12.7)).toBe(12);
    expect(normalizeSeats("brokerage", Number.NaN)).toBe(1);
    expect(normalizeSeats("brokerage", 9999)).toBe(100);
    expect(normalizeSeats("pro", 7)).toBe(1);
  });
  it("blocks seat changes below the minimum or below active members", () => {
    expect(seatChangeError("team", 6, 4)).toBeNull();
    expect(seatChangeError("team", 4, 2)).toMatch(/at least 5/);
    expect(seatChangeError("team", 6, 8)).toMatch(/8 active members/);
    expect(seatChangeError("pro", 6, 1)).toMatch(/Team or Brokerage/);
  });
  it("team members inherit a Team/Brokerage plan, but not someone else's Pro", () => {
    const team = sub({ plan: "team" });
    expect(bestPlan(null, [team], NOW)).toBe("team");
    expect(bestPlan(sub({ plan: "starter" }), [sub({ plan: "brokerage" })], NOW)).toBe("brokerage");
    expect(bestPlan(null, [sub({ plan: "pro" })], NOW)).toBe("free");
    expect(bestPlan(null, [sub({ plan: "team", status: "canceled" })], NOW)).toBe("free");
    expect(bestPlan(sub({ plan: "pro" }), [], NOW)).toBe("pro");
  });
  it("maps all four Stripe prices and treats unknown stored plans as free", () => {
    const prices = { starter: "p1", pro: "p2", team: "p3", brokerage: "p4" };
    expect(["p1", "p2", "p3", "p4"].map((id) => planForPrice(id, prices))).toEqual(["starter", "pro", "team", "brokerage"]);
    expect(effectivePlan(sub({ plan: "legacy" as never }), NOW)).toBe("free");
  });
});
