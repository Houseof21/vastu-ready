import { NextResponse } from "next/server";
import { buildDemoActivity } from "@/data/demo-activity";
import { DEMO_PROPERTIES } from "@/data/demo";
import { loadLiveActivity } from "@/lib/activity-server";

export const dynamic = "force-dynamic";

/**
 * Hot Sheet 2.0 activity: listing records (with listed-at precision), change
 * events and the last successful sync. mode=demo → fictional history replayed
 * through the real engine; mode=live → persisted authorized-feed activity, or an
 * honest "not connected" when no feed is syncing. Review state is NOT here — it's
 * per-user and lives in the user's own owner-scoped state.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") === "live" ? "live" : "demo";
  const now = Date.now();

  if (mode === "live") {
    const live = await loadLiveActivity();
    return NextResponse.json({ mode, now, ...live });
  }

  const store = buildDemoActivity(now);
  const ids = new Set(Object.values(store.records).map((r) => r.propertyId));
  return NextResponse.json({
    mode,
    now,
    connected: false,
    demo: true,
    message: "Fictional demo activity — not a live MLS feed.",
    records: Object.values(store.records),
    events: Object.values(store.events),
    lastSuccessfulSyncAt: store.lastSuccessfulSyncAt,
    properties: DEMO_PROPERTIES.filter((p) => ids.has(p.id)),
  });
}
