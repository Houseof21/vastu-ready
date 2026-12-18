import { NextResponse, type NextRequest } from "next/server";
import { getServerSupabase } from "@/lib/supabase/server";
import { getStripe, isBillingConfigured, readSubscription } from "@/lib/billing-server";
import { env } from "@/lib/env";

/** Open the Stripe customer portal (change plan, card, cancel, invoices). */
export async function POST(req: NextRequest) {
  if (!isBillingConfigured()) return NextResponse.json({ error: "Billing isn't configured yet." }, { status: 503 });
  const sb = await getServerSupabase();
  const user = sb ? (await sb.auth.getUser()).data.user : null;
  if (!sb || !user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const sub = await readSubscription(sb, user.id);
  if (!sub?.customerId) return NextResponse.json({ error: "No billing account yet — choose a plan first." }, { status: 404 });
  const origin = env.appUrl.replace(/\/$/, "") || req.nextUrl.origin;
  const portal = await getStripe()!.billingPortal.sessions.create({
    customer: sub.customerId,
    return_url: `${origin}/settings`,
  });
  return NextResponse.json({ url: portal.url });
}
