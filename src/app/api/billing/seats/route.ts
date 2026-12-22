import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";
import { getStripe, isBillingConfigured, readSubscription } from "@/lib/billing-server";
import { effectivePlan, seatChangeError } from "@/domain/billing";

const Body = z.object({ seats: z.number().int() });

/**
 * Change the seat count of the signed-in owner's Team/Brokerage subscription.
 * Stripe prorates; the webhook then writes the new count and the team's seat limit.
 */
export async function POST(req: NextRequest) {
  if (!isBillingConfigured()) return NextResponse.json({ error: "Billing isn't configured yet." }, { status: 503 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a whole number of seats." }, { status: 400 });

  const sb = await getServerSupabase();
  const user = sb ? (await sb.auth.getUser()).data.user : null;
  if (!sb || !user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const sub = await readSubscription(sb, user.id);
  if (!sub?.subscriptionId) return NextResponse.json({ error: "Only the person who pays for the team can change seats." }, { status: 403 });

  let activeMembers = 1;
  if (sub.orgId) {
    const { count } = await sb.from("memberships").select("user_id", { count: "exact", head: true }).eq("org_id", sub.orgId).eq("status", "active");
    activeMembers = count ?? 1;
  }
  const problem = seatChangeError(effectivePlan(sub), parsed.data.seats, activeMembers);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const stripe = getStripe()!;
  const current = await stripe.subscriptions.retrieve(sub.subscriptionId);
  const item = current.items.data[0];
  if (!item) return NextResponse.json({ error: "Your subscription has no billable item. Open Manage billing." }, { status: 409 });
  await stripe.subscriptions.update(current.id, {
    items: [{ id: item.id, quantity: parsed.data.seats }],
    proration_behavior: "create_prorations",
  });
  return NextResponse.json({ ok: true, seats: parsed.data.seats });
}
