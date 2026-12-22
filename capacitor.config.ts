import type { CapacitorConfig } from "@capacitor/cli";

/**
 * iOS + Android store apps. They load the same production site (one codebase, one
 * account system), adding native push notifications, the Android back button and
 * an offline screen. Set CAP_APP_ID to your final reverse-domain id BEFORE the first
 * store upload — it can't change afterwards. See docs/MOBILE.md.
 */
const serverUrl = process.env.CAP_SERVER_URL || "https://vastu-ready.vercel.app";

const config: CapacitorConfig = {
  appId: process.env.CAP_APP_ID || "com.vastuready.app",
  appName: "Vastu Ready",
  webDir: "mobile/www",
  server: {
    url: `${serverUrl}/home?source=app`,
    errorPath: "offline.html",
    allowNavigation: [new URL(serverUrl).host],
  },
  ios: { contentInset: "automatic" },
  android: { allowMixedContent: false },
  plugins: {
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
  },
};

export default config;
