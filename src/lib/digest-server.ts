import { getAdminSupabase } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/env";
import { brand } from "@/config/brand";
import { buildDigests, digestEmail, type DigestEvent, type DigestPref, type DigestRead, type DigestSent } from "@/domain/activity-digest";

/** Server-only. Sends opt-in "new activity" emails for shared workspaces. */
export function digestConfigured(): boolean {
  return Boolean(isSupabaseConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() && process.env.RESEND_API_KEY?.trim() && process.env.CRON_SECRET?.trim());
}

export type DigestRunSummary = { ok: boolean; message: string; candidates: number; sent: number; failed: number };

export async function runWorkspaceDigest(now = Date.now()): Promise<DigestRunSummary> {
  const none = { candidates: 0, sent: 0, failed: 0 };
  if (!digestConfigured()) return { ok: false, message: "Workspace email notices not configured.", ...none };
  const admin = getAdminSupabase()!;
  const { data: prefRows, error: pe } = await admin.from("notification_prefs").select("user_id,client_id,email,muted").eq("email", true).limit(5000);
  if (pe) return { ok: false, message: pe.message, ...none };
  const prefs: DigestPref[] = (prefRows ?? []).map((r) => ({ userId: r.user_id, clientId: r.client_id, email: r.email, muted: r.muted ?? [] }));
  if (!prefs.length) return { ok: true, message: "Nobody has opted in.", ...none };
  const clientIds = [...new Set(prefs.map((p) => p.clientId))];
  const userIds = [...new Set(prefs.map((p) => p.userId))];
  const since = new Date(now - 14 * 86_400_000).toISOString();
  const [ev, rd, sl] = await Promise.all([
    admin.from("workspace_events").select("client_id,actor_id,property_id,at").in("client_id", clientIds).gte("at", since).limit(20000),
    admin.from("notification_reads").select("user_id,client_id,scope,read_at").in("user_id", userIds).limit(20000),
    admin.from("workspace_digest_log").select("user_id,client_id,last_event_at").in("user_id", userIds).limit(20000),
  ]);
  if (ev.error) return { ok: false, message: ev.error.message, ...none };
  const events: DigestEvent[] = (ev.data ?? []).map((e) => ({ clientId: e.client_id, actorId: e.actor_id, propertyId: e.property_id, at: Date.parse(e.at) }));
  const reads: DigestRead[] = (rd.data ?? []).map((r) => ({ userId: r.user_id, clientId: r.client_id, scope: r.scope, readAt: Date.parse(r.read_at) }));
  const sent: DigestSent[] = (sl.data ?? []).map((s) => ({ userId: s.user_id, clientId: s.client_id, lastEventAt: Date.parse(s.last_event_at) }));
  const digests = buildDigests(events, prefs, reads, sent, now);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  let ok = 0;
  let failed = 0;
  for (const d of digests) {
    const { data: u } = await admin.auth.admin.getUserById(d.userId);
    const to = u.user?.email;
    if (!to) {
      failed++;
      continue;
    }
    const msg = digestEmail(d, appUrl, brand.name);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.ALERTS_FROM_EMAIL || `${brand.name} <alerts@resend.dev>`, to: [to], ...msg }),
    });
    if (!res.ok) {
      failed++;
      continue;
    }
    ok++;
    await admin.from("workspace_digest_log").upsert({ user_id: d.userId, client_id: d.clientId, last_event_at: new Date(d.newestAt).toISOString(), sent_at: new Date(now).toISOString() }, { onConflict: "user_id,client_id" });
  }
  return { ok: true, message: `Checked ${prefs.length} opt-ins.`, candidates: digests.length, sent: ok, failed };
}
