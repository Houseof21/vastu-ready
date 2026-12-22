"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { PushNotifications } from "@capacitor/push-notifications";

/**
 * Store-app glue (no-op on the website): tapping a notification opens the right
 * page, and Android's back button goes back instead of closing the app.
 */
export function NativeBridge() {
  const router = useRouter();
  React.useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    document.documentElement.classList.add("native-app");
    const subs = [
      PushNotifications.addListener("pushNotificationActionPerformed", (a) => {
        const url = (a.notification.data as { url?: string } | undefined)?.url;
        if (url && url.startsWith("/")) router.push(url);
      }),
      App.addListener("backButton", ({ canGoBack }) => {
        if (canGoBack) window.history.back();
        else void App.exitApp();
      }),
    ];
    return () => {
      subs.forEach((p) => void p.then((h) => h.remove()));
    };
  }, [router]);
  return null;
}
