import { createSign } from "node:crypto";
import * as webpush from "web-push";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { planPushes, pushPayload, type PushEvent } from "@/domain/push";

/** Server-only push delivery: Web Push (website/installed app) and FCM (store apps). */

export function webPushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() && process.env.VAPID_PRIVATE_KEY?.trim() && process.env.VAPID_SUBJECT?.trim());
}
type ServiceAccount = { client_email: string; private_key: string; project_id: string };
function fcmAccount(): ServiceAccount | null {
  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) return null;
    const j = JSON.parse(raw) as ServiceAccount;
    return j.client_email && j.private_key && j.project_id ? j : null;
  } catch {
    return null;
  }
}
export function nativePushConfigured(): boolean {
  return fcmAccount() !== null;
}

let fcmToken: { token: string; exp: number } | null = null;
async function fcmAccessToken(sa: ServiceAccount): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000);
  if (fcmToken && fcmToken.exp - 60 > now) return fcmToken.token;
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key).toString("base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
  });
  if (!res.ok) return null;
  const j = (await res.json()) as { access_token: string; expires_in: number };
  fcmToken = { token: j.access_token, exp: now + j.expires_in };
  return j.access_token;
}

type Sub = { id: string; kind: "web" | "fcm"; endpoint: string | null; p256dh: string | null; auth: string | null; token: string | null };

export async function sendToUsers(userIds: string[], payload: ReturnType<typeof pushPayload>): Promise<{ sent: number; removed: number }> {
  const admin = getAdminSupabase();
  if (!admin || !userIds.length) return { sent: 0, removed: 0 };
  const { data } = await admin.from("push_subscriptions").select("id,kind,endpoint,p256dh,auth,token").in("user_id", userIds);
  const subs = (data ?? []) as Sub[];
  let sent = 0;
  const dead: string[] = [];
  if (webPushConfigured()) webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const sa = fcmAccount();
  const access = sa && subs.some((s) => s.kind === "fcm") ? await fcmAccessToken(sa) : null;
  await Promise.all(
    subs.map(async (s) => {
      try {
        if (s.kind === "web" && webPushConfigured() && s.endpoint && s.p256dh && s.auth) {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 60 * 60 * 24 });
          sent++;
        } else if (s.kind === "fcm" && sa && access && s.token) {
          const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
            method: "POST",
            headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
            body: JSON.stringify({ message: { token: s.token, notification: { title: payload.title, body: payload.body }, data: { url: payload.url } } }),
          });
          if (r.status === 404 || r.status === 400) dead.push(s.id);
          else if (r.ok) sent++;
        }
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(s.id);
      }
    }),
  );
  if (dead.length) await admin.from("push_subscriptions").delete().in("id", dead);
  return { sent, removed: dead.length };
}

/** Called after an action; pushes the other participants about the actor's new events. */
export async function notifyWorkspace(clientId: string, actorId: string): Promise<{ sent: number }> {
  const admin = getAdminSupabase();
  if (!admin || (!webPushConfigured() && !nativePushConfigured())) return { sent: 0 };
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const [ev, client, members, prefs, logged] = await Promise.all([
    admin.from("workspace_events").select("id,actor_id,property_id").eq("client_id", clientId).eq("actor_id", actorId).gte("at", since).limit(100),
    admin.from("clients").select("assigned_agent_id").eq("id", clientId).maybeSingle(),
    admin.from("client_members").select("user_id").eq("client_id", clientId),
    admin.from("notification_prefs").select("user_id,muted").eq("client_id", clientId),
    admin.from("push_log").select("event_id").eq("client_id", clientId).gte("sent_at", since),
  ]);
  const events: PushEvent[] = ((ev.data ?? []) as { id: string; actor_id: string | null; property_id: string | null }[]).map((e) => ({ id: e.id, actorId: e.actor_id, propertyId: e.property_id }));
  const recipients = [...((members.data ?? []) as { user_id: string }[]).map((m) => m.user_id), (client.data as { assigned_agent_id: string | null } | null)?.assigned_agent_id].filter((x): x is string => !!x);
  const muted = Object.fromEntries(((prefs.data ?? []) as { user_id: string; muted: string[] }[]).map((p) => [p.user_id, p.muted ?? []]));
  const plan = planPushes(events, actorId, recipients, muted, new Set(((logged.data ?? []) as { event_id: string }[]).map((l) => l.event_id)));
  if (!plan.length) return { sent: 0 };
  const ids = [...new Set(plan.flatMap((p) => p.eventIds))];
  await admin.from("push_log").upsert(ids.map((event_id) => ({ client_id: clientId, event_id })), { onConflict: "client_id,event_id", ignoreDuplicates: true });
  let sent = 0;
  for (const p of plan) sent += (await sendToUsers([p.userId], pushPayload(clientId, p.count))).sent;
  return { sent };
}
