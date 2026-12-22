import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase/server";
import { isBillingConfigured, isBillingEnforced, readAccess } from "@/lib/billing-server";
import { ALL_FEATURES, activeClientLimit, planFeatures, type PlanId } from "@/domain/billing";

export const dynamic = "force-dynamic";

/** Non-secret billing state for the signed-in user (plan, status, seats, entitlements). */
export async function GET() {
  const configured = isBillingConfigured();
  const enforced = isBillingEnforced();
  const sb = await getServerSupabase();
  const user = sb ? (await sb.auth.getUser()).data.user : null;
  const access = sb && user ? await readAccess(sb, user.id) : { plan: "free" as PlanId, own: null, viaTeam: false };
  const own = access.own;
  return NextResponse.json({
    configured,
    enforced,
    signedIn: !!user,
    plan: access.plan,
    /** True when access comes from a team's Team/Brokerage plan rather than the user's own. */
    viaTeam: access.viaTeam,
    status: access.viaTeam ? null : (own?.status ?? null),
    seats: own?.seats ?? 1,
    paysForTeam: !!own?.orgId,
    currentPeriodEnd: access.viaTeam ? null : (own?.currentPeriodEnd ?? null),
    cancelAtPeriodEnd: access.viaTeam ? false : (own?.cancelAtPeriodEnd ?? false),
    hasBillingAccount: !!own?.customerId,
    trialDays: trialDays(),
    activeClientLimit: enforced ? activeClientLimit(access.plan) : null,
    // When billing isn't enforced, everything is open (demo / soft launch).
    features: enforced ? planFeatures(access.plan) : ALL_FEATURES,
  });
}

function trialDays(): number {
  const n = Number.parseInt(process.env.STRIPE_TRIAL_DAYS ?? "14", 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
