import { NextResponse, type NextRequest } from "next/server";
import { runFacingBatch } from "@/lib/facing-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Scheduled facing-estimate batch (Vercel Cron, Bearer CRON_SECRET). */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const r = await runFacingBatch(Number(process.env.FACING_BATCH_SIZE ?? 20));
  return NextResponse.json(r, { status: r.ok ? 200 : 503 });
}
