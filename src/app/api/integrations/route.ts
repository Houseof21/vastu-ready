import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { isBillingConfigured, isBillingEnforced, stripePrices } from "@/lib/billing-server";
import { isMlsCatalogConfigured } from "@/providers/mls-catalog";
import { isRentcastConfigured } from "@/providers/rentcast";
import { alertsConfigured } from "@/lib/alerts-server";

export const dynamic = "force-dynamic";

const set = (k: string) => Boolean(process.env[k]?.trim());

/**
 * Which integrations are switched on — booleans ONLY, never values. Lets the
 * owner verify Vercel env setup from Settings without exposing a secret.
 */
export async function GET() {
  const prices = stripePrices();
  return NextResponse.json({
    accounts: { on: isSupabaseConfigured(), detail: set("SUPABASE_SERVICE_ROLE_KEY") ? "service role set" : "service role key missing (needed for billing webhook + alerts)" },
    billing: {
      on: isBillingConfigured(),
      detail: [
        set("STRIPE_SECRET_KEY") ? null : "STRIPE_SECRET_KEY missing",
        set("STRIPE_WEBHOOK_SECRET") ? null : "STRIPE_WEBHOOK_SECRET missing",
        ...(["starter", "pro", "team", "brokerage"] as const).map((p) => (prices[p] ? null : `STRIPE_PRICE_${p.toUpperCase()} missing`)),
        isBillingEnforced() ? "paid routes gated" : "routes open",
      ].filter(Boolean).join(" · "),
    },
    mlsInventory: { on: isMlsCatalogConfigured(), detail: isMlsCatalogConfigured() ? "Trestle credentials set" : "waiting on Doorify/Trestle approval" },
    listingsFallback: { on: isRentcastConfigured(), detail: "RentCast" },
    alerts: { on: alertsConfigured(), detail: [set("RESEND_API_KEY") ? null : "RESEND_API_KEY missing", set("CRON_SECRET") ? null : "CRON_SECRET missing"].filter(Boolean).join(" · ") || "email + schedule ready" },
  });
}
