"use client";

import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";

/**
 * Turn notifications on for this device: Web Push in browsers / the installed web
 * app, native push (FCM, which also delivers to iOS via APNs) inside the store apps.
 * Every path asks the person first and stores the device only under their account.
 */
export type PushSupport = "native" | "web" | "unsupported";

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  if (Capacitor.isNativePlatform()) return "native";
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) return "web";
  return "unsupported";
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function post(body: unknown): Promise<string | null> {
  const r = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (r.ok) return null;
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  return j.error ?? "Couldn't turn on notifications.";
}

export async function webPushEnabled(): Promise<boolean> {
  if (pushSupport() !== "web") return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return !!(await reg?.pushManager.getSubscription());
}

export async function enablePush(): Promise<string | null> {
  const kind = pushSupport();
  if (kind === "native") {
    const perm = await PushNotifications.requestPermissions();
    if (perm.receive !== "granted") return "Notifications are blocked in your phone's settings.";
    return new Promise((resolve) => {
      void PushNotifications.addListener("registration", async (t) => {
        resolve(await post({ kind: "fcm", token: t.value, platform: Capacitor.getPlatform() === "ios" ? "ios" : "android" }));
      });
      void PushNotifications.addListener("registrationError", () => resolve("This app build isn't set up for notifications yet."));
      void PushNotifications.register();
    });
  }
  if (kind === "web") {
    const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!key) return "Notifications aren't set up for this site yet.";
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return "Notifications are blocked in your browser settings.";
    const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) }));
    const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
    return post({ kind: "web", endpoint: j.endpoint, keys: j.keys });
  }
  return "This browser doesn't support notifications. On iPhone, add the site to your Home Screen first.";
}

export async function disablePush(): Promise<void> {
  if (pushSupport() === "web") {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
      await sub.unsubscribe();
    }
  } else if (pushSupport() === "native") {
    await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: "{}" });
    await PushNotifications.unregister();
  }
}

/** Fire-and-forget nudge after a workspace action (server verifies everything). */
let pending: ReturnType<typeof setTimeout> | null = null;
export function nudgeWorkspace(clientId: string) {
  if (pending) clearTimeout(pending);
  pending = setTimeout(() => {
    void fetch("/api/push/notify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId }) }).catch(() => undefined);
  }, 1500);
}
