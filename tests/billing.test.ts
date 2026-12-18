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
