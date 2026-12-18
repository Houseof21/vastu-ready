import { getAdminSupabase } from "@/lib/supabase/admin";
import { isSupabaseConfigured, env } from "@/lib/env";
import { getPropertyProvider } from "@/providers/property";
import { analyzeProperty } from "@/domain/scoring";
import type { AutoMatch } from "@/domain/auto-match";
import { criteriaOf } from "@/domain/criteria";
import { propertyEvidence } from "@/domain/evidence";
import { evaluateMatch, compareMatches } from "@/domain/match";
import { isDue, newMatches, alertEmail, radarEmail } from "@/domain/alerts";
import { buildOpportunities } from "@/domain/opportunity";
import type { ActivityEvent, ListingRecord } from "@/domain/activity";
import { billingEnforced, hasFeature, type PlanId } from "@/domain/billing";
import { DEMO_PREFERENCES } from "@/data/demo";
import type { SavedSearch } from "@/domain/search";
import type { UserPreferences } from "@/domain/profile";

/** Server-only saved-search alert job. Never import from client code. */

export function alertsConfigured(): boolean {
  return Boolean(
    isSupabaseConfigured() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() &&
      process.env.RESEND_API_KEY?.trim() &&
      process.env.CRON_SECRET?.trim(),
  );
}

async function sendEmail(to: string, msg: { subject: string; html: string; text: string }): Promise<boolean> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.ALERTS_FROM_EMAIL || "Vastu Ready <alerts@resend.dev>",
      to: [to],
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
    }),
  });
  return res.ok;
}

export type AlertRunSummary = {
  ok: boolean;
  message: string;
  users: number;
  searchesChecked: number;
  emailsSent: number;
  homesAlerted: number;
};

export async function runAlerts(now = Date.now()): Promise<AlertRunSummary> {
  const empty = { users: 0, searchesChecked: 0, emailsSent: 0, homesAlerted: 0 };
  if (!alertsConfigured()) return { ok: false, message: "Alerts not configured.", ...empty };
  const admin = getAdminSupabase()!;

  const provider = getPropertyProvider();
  // Honest: never email sample/demo homes as if they were new listings.
  if (provider.isMock) return { ok: true, message: "No live inventory source configured; nothing to alert on.", ...empty };
  const catalog = await provider.list();
  if (!catalog.length) return { ok: true, message: "Live inventory returned no homes.", ...empty };

  const enforced = billingEnforced({
    stripeSecretKey: process.env.STRIPE_SECRET_KEY,
    supabaseConfigured: isSupabaseConfigured(),
    enforcedFlag: process.env.BILLING_ENFORCED,
  });

  // Live activity for change alerts (price into budget, back on market). Live only.
  const since = new Date(now - 36 * 3_600_000).toISOString();
  const [{ data: actRecs }, { data: actEvs }] = await Promise.all([
    admin.from("listing_records").select("record,property").gte("last_observed_at", since).limit(2000),
    admin.from("listing_events").select("payload").gte("at", since).in("type", ["price_change", "back_on_market"]).limit(5000),
  ]);
  const liveRecords = ((actRecs ?? []) as { record: ListingRecord; property: import("@/domain/property").Property | null }[]);
  const liveEvents = ((actEvs ?? []) as { payload: ActivityEvent }[]).map((e) => e.payload);
  const liveProps = new Map(liveRecords.filter((r) => r.property).map((r) => [r.property!.id, r.property!]));

  const { data: rows, error } = await admin.from("user_state").select("user_id,state");
  if (error) return { ok: false, message: error.message, ...empty };

  const summary = { ...empty };
  for (const row of (rows ?? []) as { user_id: string; state: Record<string, unknown> }[]) {
    const searches = ((row.state?.savedSearches as SavedSearch[] | undefined) ?? []).filter((s) => s.notify !== "off");
    if (!searches.length) continue;

    if (enforced) {
      const { data: sub } = await admin
        .from("subscriptions")
        .select("plan,status,current_period_end,cancel_at_period_end")
        .eq("user_id", row.user_id)
        .maybeSingle();
      const s = sub as { plan: PlanId; status: string; current_period_end: string | null; cancel_at_period_end: boolean } | null;
      const rec = s
        ? { plan: s.plan, status: s.status, currentPeriodEnd: s.current_period_end ? Date.parse(s.current_period_end) : null, cancelAtPeriodEnd: s.cancel_at_period_end }
        : null;
      if (!hasFeature(rec, "alerts", now)) continue;
    }

    const { data: u } = await admin.auth.admin.getUserById(row.user_id);
    const email = u?.user?.email;
    if (!email) continue;
    summary.users++;

    const prefs = (row.state?.preferences as UserPreferences | null) ?? DEMO_PREFERENCES;
    const at = new Date(now).toISOString();
    const evidence = catalog.map((p) => ({ p, e: propertyEvidence(p) }));

    const { data: runs } = await admin.from("alert_runs").select("search_id,last_sent_at").eq("user_id", row.user_id);
    const lastSent = new Map(((runs ?? []) as { search_id: string; last_sent_at: string }[]).map((r) => [r.search_id, Date.parse(r.last_sent_at)]));

    for (const search of searches) {
      if (!isDue(search, lastSent.get(search.id) ?? null, now)) continue;
      summary.searchesChecked++;
      // Shared engine; only CONFIRMED matches are alerted as matches.
      const criteria = criteriaOf(search);
      const matches: AutoMatch[] = evidence
        .map(({ p, e }) => ({ id: p.id, p, match: evaluateMatch(criteria, e, { now }) }))
        .filter((x) => x.match.bucket === "confirmed")
        .sort(compareMatches)
        .slice(0, 50)
        .map(({ p, match }) => {
          const facing = match.rules.find((r) => r.field === "facing");
          return {
            property: p,
            analysis: analyzeProperty(p, prefs, at),
            rankScore: match.preferenceScore ?? 100,
            facingFit: !facing ? "any" : facing.outcome === "pass" ? "match" : "unknown",
          };
        });
      if (!matches.length) continue;
      const { data: sentRows } = await admin
        .from("alert_deliveries")
        .select("property_id")
        .eq("user_id", row.user_id)
        .eq("search_id", search.id);
      const sent = new Set(((sentRows ?? []) as { property_id: string }[]).map((r) => r.property_id));
      const fresh = newMatches(matches, sent);
      if (!fresh.length) continue;

      const ok = await sendEmail(
        email,
        alertEmail({ searchName: search.name, searchId: search.id, matches: fresh, appUrl: env.appUrl }),
      );
      if (!ok) continue; // not recorded → retried next run
      summary.emailsSent++;
      summary.homesAlerted += fresh.length;
      await admin
        .from("alert_deliveries")
        .upsert(fresh.map((m) => ({ user_id: row.user_id, search_id: search.id, property_id: m.property.id, sent_at: at })), {
          onConflict: "user_id,search_id,property_id",
        });
      await admin.from("alert_runs").upsert({ user_id: row.user_id, search_id: search.id, last_sent_at: at }, { onConflict: "user_id,search_id" });
    }

    // Opt-in change alerts, deduped per event identity in the same delivery log.
    for (const search of searches) {
      const cats = search.alertCategories;
      if (!cats || (!cats.priceIntoBudget && !cats.backOnMarket) || !liveEvents.length) continue;
      const { opportunities } = buildOpportunities({
        records: liveRecords.map((r) => r.record),
        events: liveEvents,
        evidenceFor: (id) => (liveProps.get(id) ? propertyEvidence(liveProps.get(id)!) : null),
        profiles: [{ profileId: search.id, clientName: "you", criteria: criteriaOf(search) }],
        now,
        snapshot: {},
        windowMs: 36 * 3_600_000,
      });
      const wanted = opportunities.filter(
        (o) => (o.type === "price_into_budget" && cats.priceIntoBudget) || (o.type === "back_on_market_match" && cats.backOnMarket),
      );
      if (!wanted.length) continue;
      const { data: sentRows } = await admin.from("alert_deliveries").select("property_id").eq("user_id", row.user_id).eq("search_id", search.id);
      const sent = new Set(((sentRows ?? []) as { property_id: string }[]).map((r) => r.property_id));
      const fresh = wanted.filter((o) => !sent.has(o.id)).slice(0, 10);
      if (!fresh.length) continue;
      const items = fresh.map((o) => ({ o, address: liveProps.get(o.propertyId)?.address.line1 ?? o.propertyId }));
      const ok = await sendEmail(email, radarEmail({ searchName: search.name, searchId: search.id, items, appUrl: env.appUrl }));
      if (!ok) continue; // not logged → retried next run
      summary.emailsSent++;
      summary.homesAlerted += fresh.length;
      await admin.from("alert_deliveries").upsert(
        fresh.map((o) => ({ user_id: row.user_id, search_id: search.id, property_id: o.id, sent_at: at })),
        { onConflict: "user_id,search_id,property_id" },
      );
    }
  }
  return { ok: true, message: "Alert run complete.", ...summary };
}
