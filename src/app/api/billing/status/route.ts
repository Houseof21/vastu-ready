import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase/server";
import { isBillingConfigured, isBillingEnforced, readSubscription } from "@/lib/billing-server";
import { effectivePlan, entitlements } from "@/domain/billing";

export const dynamic = "force-dynamic";

/** Non-secret billing state for the signed-in user (plan, status, entitlements). */
export async function GET() {
  const configured = isBillingConfigured();
  const enforced = isBillingEnforced();
  const sb = await getServerSupabase();
  const user = sb ? (await sb.auth.getUser()).data.user : null;
  const sub = sb && user ? await readSubscription(sb, user.id) : null;
  return NextResponse.json({
    configured,
    enforced,
    signedIn: !!user,
    plan: effectivePlan(sub),
    status: sub?.status ?? null,
    currentPeriodEnd: sub?.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
    hasBillingAccount: !!sub?.customerId,
    // When billing isn't enforced, everything is open (demo / soft launch).
    features: enforced ? entitlements(sub) : ["auto_match", "client_portal", "hot_sheet", "alerts"],
  });
}
