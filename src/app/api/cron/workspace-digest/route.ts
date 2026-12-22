import { NextResponse, type NextRequest } from "next/server";
import { runWorkspaceDigest } from "@/lib/digest-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Vercel Cron (vercel.json), `Authorization: Bearer $CRON_SECRET` only. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const summary = await runWorkspaceDigest();
  return NextResponse.json(summary, { status: summary.ok ? 200 : 503 });
}
