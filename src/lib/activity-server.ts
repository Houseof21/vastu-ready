import { getAdminSupabase } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/supabase/server";
import { isMlsCatalogConfigured, marketFilter, CATALOG_SELECT, PLATFORM_CTX, list } from "@/providers/mls-catalog";
import { getToken, withTimeout } from "@/providers/mls/trestle";
import { resoToObservation, resoToProperty, type ResoProperty } from "@/providers/mls/reso";
import { diffObservation, type ActivityEvent, type ListingRecord } from "@/domain/activity";
import type { Property } from "@/domain/property";

/**
 * Server-only live Hot Sheet: incremental, idempotent MLS sync into
 * listing_records / listing_events, and authenticated reads.
 *
 * Sync contract:
 *  - query records modified after (watermark − overlap), paging nextLink;
 *  - diff each against its stored record (deterministic event ids → replays no-op);
 *  - persist records + events FIRST; only then advance last_successful_sync_at;
 *  - on any failure, record the error and leave the watermark unchanged.
 */

const SOURCE = "doorify";
const OVERLAP_MS = 2 * 60 * 60 * 1000;
const MAX_PAGES = 20;

export type LiveActivity = {
  connected: boolean;
  demo: false;
  message: string;
  records: ListingRecord[];
  events: ActivityEvent[];
  lastSuccessfulSyncAt: number | null;
  lastError: string | null;
  properties: Property[];
};

const notConnected = (message: string): LiveActivity => ({
  connected: false,
  demo: false,
  message,
  records: [],
  events: [],
  lastSuccessfulSyncAt: null,
  lastError: null,
  properties: [],
});

export async function loadLiveActivity(): Promise<LiveActivity> {
  if (!isMlsCatalogConfigured()) return notConnected("No authorized MLS feed is connected yet (Doorify/Trestle approval pending).");
  const admin = getAdminSupabase();
  if (!admin) return notConnected("Live activity storage isn't configured (Supabase service role missing).");
  // Licensed data: only signed-in users (route is also plan-gated when billing is on).
  if (!(await getCurrentUser())) return notConnected("Sign in to view live MLS activity.");

  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data: recs, error: e1 }, { data: evs, error: e2 }, { data: st }] = await Promise.all([
    admin.from("listing_records").select("record,property").gte("last_observed_at", since).limit(2000),
    admin.from("listing_events").select("payload").gte("at", since).order("at", { ascending: false }).limit(5000),
    admin.from("sync_state").select("last_successful_sync_at,last_error").eq("source", SOURCE).maybeSingle(),
  ]);
  if (e1 || e2) return notConnected(`Couldn't read live activity: ${(e1 ?? e2)!.message}`);
  const state = st as { last_successful_sync_at: string | null; last_error: string | null } | null;
  const rows = (recs ?? []) as { record: ListingRecord; property: Property | null }[];
  return {
    connected: true,
    demo: false,
    message: state?.last_successful_sync_at ? "Live MLS activity." : "Connected — waiting for the first successful sync.",
    records: rows.map((r) => r.record),
    events: ((evs ?? []) as { payload: ActivityEvent }[]).map((e) => e.payload),
    lastSuccessfulSyncAt: state?.last_successful_sync_at ? Date.parse(state.last_successful_sync_at) : null,
    lastError: state?.last_error ?? null,
    properties: rows.map((r) => r.property).filter((p): p is Property => p != null),
  };
}

export async function runMlsSync(now = Date.now()): Promise<{ ok: boolean; message: string; records: number; events: number }> {
  if (!isMlsCatalogConfigured()) return { ok: false, message: "MLS feed not configured.", records: 0, events: 0 };
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, message: "Supabase service role not configured.", records: 0, events: 0 };

  const { data: st } = await admin.from("sync_state").select("last_successful_sync_at").eq("source", SOURCE).maybeSingle();
  const watermark = (st as { last_successful_sync_at: string | null } | null)?.last_successful_sync_at
    ? Date.parse((st as { last_successful_sync_at: string }).last_successful_sync_at)
    : null;
  await admin.from("sync_state").upsert({ source: SOURCE, last_attempt_at: new Date(now).toISOString() }, { onConflict: "source" });

  try {
    const tok = await getToken(PLATFORM_CTX);
    if ("error" in tok) throw new Error(tok.error);
    const area = marketFilter({
      cities: list(process.env.TRESTLE_MARKET_CITIES ?? "Raleigh,Cary,Apex,Morrisville,Durham,Chapel Hill,Wake Forest,Holly Springs"),
      counties: list(process.env.TRESTLE_MARKET_COUNTIES),
      propertyType: process.env.TRESTLE_PROPERTY_TYPE ?? "Residential",
    }).replace("StandardStatus eq 'Active' and ", ""); // status changes need every status
    const since = new Date((watermark ?? now - 7 * 86_400_000) - OVERLAP_MS).toISOString();
    const filter = `${area} and ModificationTimestamp gt ${since}`;
    let next: string | null =
      `${tok.apiBase}/Property?$top=200&$orderby=ModificationTimestamp asc,ListingKey asc&$select=${CATALOG_SELECT}` +
      `&$expand=Media($select=MediaKey,MediaURL,MediaCategory,Order,ShortDescription)&$filter=${encodeURIComponent(filter)}`;
    const raw: ResoProperty[] = [];
    for (let page = 0; next && page < MAX_PAGES; page++) {
      const url: string = next;
      const res = await withTimeout((signal) =>
        fetch(url, { signal, cache: "no-store", headers: { Authorization: `Bearer ${tok.token}`, Accept: "application/json" } }),
      );
      if (!res.ok) throw new Error(`Feed query failed (HTTP ${res.status})`);
      const body = (await res.json()) as { value?: ResoProperty[]; "@odata.nextLink"?: string };
      raw.push(...(body.value ?? []));
      next = body["@odata.nextLink"] ?? null;
    }
    if (next) throw new Error(`More than ${MAX_PAGES} pages changed; watermark held so the next run continues.`);

    const keys = raw.map((r) => `${SOURCE}:${r.ListingKey || r.ListingId}`);
    const { data: prevRows } = keys.length
      ? await admin.from("listing_records").select("key,record").in("key", keys)
      : { data: [] };
    const prev = new Map(((prevRows ?? []) as { key: string; record: ListingRecord }[]).map((r) => [r.key, r.record]));

    const recordRows: Record<string, unknown>[] = [];
    const eventRows: Record<string, unknown>[] = [];
    for (const r of raw) {
      const prop = resoToProperty(r, { sourceMls: SOURCE, driveMinutes: null });
      const obs = resoToObservation(r, SOURCE, prop?.id ?? null);
      if (!obs) continue;
      const { record, events } = diffObservation(prev.get(obs.key) ?? null, obs, now, watermark);
      prev.set(obs.key, record);
      recordRows.push({
        key: record.key,
        source_mls: record.sourceMls,
        source_id: record.sourceId,
        property_id: record.propertyId,
        record,
        property: prop,
        listed_at: record.listedAt.value ? new Date(record.listedAt.value).toISOString() : null,
        listed_precision: record.listedAt.precision,
        first_observed_at: new Date(record.firstObservedAt).toISOString(),
        last_observed_at: new Date(record.lastObservedAt).toISOString(),
      });
      for (const e of events)
        eventRows.push({ id: e.id, listing_key: e.listingKey, type: e.type, at: new Date(e.at).toISOString(), at_source: e.atSource, payload: e });
    }

    // Persist first …
    for (let i = 0; i < recordRows.length; i += 500) {
      const { error } = await admin.from("listing_records").upsert(recordRows.slice(i, i + 500), { onConflict: "key" });
      if (error) throw new Error(error.message);
    }
    for (let i = 0; i < eventRows.length; i += 500) {
      const { error } = await admin.from("listing_events").upsert(eventRows.slice(i, i + 500), { onConflict: "id", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }
    // … then advance the watermark.
    await admin.from("sync_state").upsert(
      { source: SOURCE, last_successful_sync_at: new Date(now).toISOString(), last_error: null, last_count: recordRows.length },
      { onConflict: "source" },
    );
    return { ok: true, message: "Sync complete.", records: recordRows.length, events: eventRows.length };
  } catch (e) {
    const message = (e as Error).message.slice(0, 500);
    await admin.from("sync_state").upsert({ source: SOURCE, last_error: message }, { onConflict: "source" });
    return { ok: false, message, records: 0, events: 0 };
  }
}
