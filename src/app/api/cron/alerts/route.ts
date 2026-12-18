import { NextResponse, type NextRequest } from "next/server";
import { runAlerts } from "@/lib/alerts-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Scheduled by Vercel Cron (vercel.json). Vercel sends
 * `Authorization: Bearer $CRON_SECRET`; anything else is rejected.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const summary = await runAlerts();
  return NextResponse.json(summary, { status: summary.ok ? 200 : 503 });
}
