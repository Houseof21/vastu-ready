"use client";

import * as React from "react";
import { Bell, BellOff, Smartphone } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { useAuth } from "@/components/providers/auth-provider";
import { disablePush, enablePush, pushSupport, webPushEnabled } from "@/lib/push-client";
import { Button } from "@/components/ui/button";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Settings card: install the app on this device, and phone/browser notifications. */
export function AppSettings() {
  const { user, configured } = useAuth();
  const [env, setEnv] = React.useState<{ native: boolean; standalone: boolean; ios: boolean; support: ReturnType<typeof pushSupport> } | null>(null);
  const [install, setInstall] = React.useState<InstallEvent | null>(null);
  const [on, setOn] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    const native = Capacitor.isNativePlatform();
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    queueMicrotask(() => setEnv({ native, standalone, ios, support: pushSupport() }));
    void webPushEnabled().then((v) => v && setOn(true));
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!env) return null;
  const signedIn = configured && !!user;

  return (
    <section aria-labelledby="app-h" className="rounded-lg border border-line bg-surface p-4 md:p-5">
      <h2 id="app-h" className="flex items-center gap-2 text-base font-semibold text-ink">
        <Smartphone size={18} aria-hidden /> App &amp; notifications
      </h2>
      {env.native ? (
        <p className="mt-1 text-sm text-ink-2">You&apos;re using the app.</p>
      ) : env.standalone ? (
        <p className="mt-1 text-sm text-ink-2">Installed on this device.</p>
      ) : (
        <div className="mt-1 text-sm text-ink-2">
          <p>Install it on this device for a full-screen app with its own icon — same account, same data as the website.</p>
          {install ? (
            <Button
              size="sm"
              className="mt-2"
              onClick={async () => {
                await install.prompt();
                setInstall(null);
              }}
            >
              Install app
            </Button>
          ) : env.ios ? (
            <p className="mt-2">On iPhone or iPad: open this site in Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.</p>
          ) : (
            <p className="mt-2">In Chrome or Edge, use the install icon in the address bar, or the browser menu → <strong>Install app</strong>.</p>
          )}
        </div>
      )}

      <div className="mt-4 border-t border-line-2 pt-4">
        <p className="text-sm font-medium text-ink">Notifications on this device</p>
        <p className="text-xs text-ink-2">A short alert when someone adds a home, replies or updates a tour in your workspace — never listing details or message text.</p>
        {!signedIn ? (
          <p className="mt-2 text-sm text-muted">{configured ? "Sign in to turn on notifications." : "Available once accounts are switched on."}</p>
        ) : env.support === "unsupported" ? (
          <p className="mt-2 text-sm text-muted">{env.ios && !env.standalone ? "On iPhone, add the site to your Home Screen first, then turn notifications on from the app." : "This browser doesn't support notifications."}</p>
        ) : (
          <Button
            size="sm"
            variant={on ? "secondary" : "primary"}
            className="mt-2"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setMsg(null);
              if (on) {
                await disablePush();
                setOn(false);
                setMsg("Notifications turned off for this device.");
              } else {
                const e = await enablePush();
                if (e) setMsg(e);
                else {
                  setOn(true);
                  setMsg("Notifications are on for this device.");
                }
              }
              setBusy(false);
            }}
          >
            {on ? <BellOff size={16} aria-hidden /> : <Bell size={16} aria-hidden />} {on ? "Turn off" : "Turn on notifications"}
          </Button>
        )}
        {msg ? <p role="status" className="mt-2 text-sm text-ink-2">{msg}</p> : null}
      </div>
    </section>
  );
}
