import { NextResponse, type NextRequest } from "next/server";
import { runMlsSync } from "@/lib/activity-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Scheduled MLS activity sync (Vercel Cron, Bearer CRON_SECRET). */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const r = await runMlsSync();
  return NextResponse.json(r, { status: r.ok ? 200 : 503 });
}
