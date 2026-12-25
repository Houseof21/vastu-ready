"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { validateCredentials } from "@/domain/auth";

type Method = "password" | "magic-link";

/**
 * Account sign-in / sign-up.
 *
 *  - When Supabase is configured, this is REAL authentication: email+password or
 *    a passwordless magic link, backed by Supabase Auth. Passwords are typed by
 *    the user and sent straight to Supabase over TLS — never stored by the app.
 *  - When Supabase isn't configured, it stays an honest demo: it validates the
 *    email shape and continues into the experience without creating an account,
 *    and says so plainly. The credential-free demo keeps working either way.
 */
export function AuthCard({ mode }: { mode: "sign-in" | "sign-up" }) {
  const router = useRouter();
  const params = useSearchParams();
  const { configured, signInPassword, signUpPassword, signInMagicLink } = useAuth();
  const signUp = mode === "sign-up";
  // Only same-site relative paths (never "//host" or absolute URLs) — no open redirect.
  const nextRaw = params.get("next");
  const next = nextRaw && /^\/(?!\/)/.test(nextRaw) ? nextRaw : null;

  const [method, setMethod] = React.useState<Method>("password");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [note, setNote] = React.useState<string | null>(params.get("error"));
  const [sent, setSent] = React.useState<null | "confirm" | "link">(null);
  const [busy, setBusy] = React.useState(false);

  const usePassword = method === "password";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setNote(null);

    // Demo fallback: no backend configured — don't pretend to create an account.
    if (!configured) {
      const check = validateCredentials(email, password, { requirePassword: false });
      if (!check.ok) return setNote(check.message);
      router.push(signUp ? "/onboarding" : "/feed");
      return;
    }

    const check = validateCredentials(email, password, { requirePassword: usePassword });
    if (!check.ok) return setNote(check.message);

    setBusy(true);
    try {
      if (!usePassword) {
        const r = await signInMagicLink(email);
        if (!r.ok) return setNote(r.error ?? "Couldn't send the link.");
        setSent("link");
        return;
      }
      if (signUp) {
        const r = await signUpPassword(email, password);
        if (!r.ok) return setNote(r.error ?? "Couldn't create the account.");
        if (r.needsConfirmation) return setSent("confirm");
        router.push("/onboarding");
        return;
      }
      const r = await signInPassword(email, password);
      if (!r.ok) return setNote(r.error ?? "Couldn't sign in.");
      router.push(next ?? "/feed");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="w-full max-w-md">
        <h1 className="font-display text-2xl font-semibold text-ink">Check your email</h1>
        <p className="mt-2 text-sm text-ink-2">
          {sent === "confirm"
            ? `We sent a confirmation link to ${email}. Click it to finish creating your account.`
            : `We sent a sign-in link to ${email}. Click it to sign in — no password needed.`}
        </p>
        <p className="mt-4 text-xs text-muted">Didn&apos;t get it? Check spam, or try again in a moment.</p>
        <div className="mt-6">
          <ButtonLink href="/feed" variant="ghost" size="sm">Back to the app</ButtonLink>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md">
      <h1 className="font-display text-2xl font-semibold text-ink">
        {signUp ? "Create your account" : "Welcome back"}
      </h1>
      <p className="mt-1 text-sm text-ink-2">
        {signUp
          ? "Set up an account so your homes, searches, and clients follow you across devices."
          : "Sign in to pick up where you left off."}
      </p>

      {configured ? (
        <div className="mt-5 inline-flex rounded-pill border border-line p-0.5 text-xs">
          {(["password", "magic-link"] as Method[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMethod(m)}
              className={`rounded-pill px-3 py-1.5 font-medium transition-colors ${
                method === m ? "bg-sage-soft text-forest" : "text-ink-2 hover:bg-surface-2"
              }`}
            >
              {m === "password" ? "Password" : "Email link"}
            </button>
          ))}
        </div>
      ) : null}

      <form onSubmit={onSubmit} className="mt-5 space-y-3">
        <label className="block">
          <span className="text-sm font-medium text-ink">Email</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1 w-full rounded-md border border-line bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest"
          />
        </label>

        {configured && usePassword ? (
          <label className="block">
            <span className="text-sm font-medium text-ink">Password</span>
            <input
              type="password"
              autoComplete={signUp ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={signUp ? "At least 8 characters" : "Your password"}
              className="mt-1 w-full rounded-md border border-line bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest"
            />
          </label>
        ) : null}

        {note ? <p className="text-sm text-concern">{note}</p> : null}

        <Button type="submit" size="md" className="w-full" disabled={busy}>
          {busy
            ? "Working…"
            : !configured
              ? signUp
                ? "Continue"
                : "Sign in"
              : !usePassword
                ? "Email me a sign-in link"
                : signUp
                  ? "Create account"
                  : "Sign in"}
        </Button>
      </form>

      {!configured ? (
        <div className="mt-4 rounded-md border border-line bg-surface-2 p-3 text-xs leading-relaxed text-muted">
          Demo mode — no account is created and no password is collected. Real sign-in activates when the
          Supabase keys are configured.
        </div>
      ) : null}

      <p className="mt-6 text-center text-sm text-ink-2">
        {signUp ? "Already have an account?" : "New here?"}{" "}
        <Link href={signUp ? "/sign-in" : "/sign-up"} className="font-medium text-forest underline underline-offset-2">
          {signUp ? "Sign in" : "Create one"}
        </Link>
      </p>

      <div className="mt-4 text-center">
        <ButtonLink href="/feed" variant="ghost" size="sm">
          Skip — just explore the demo
        </ButtonLink>
      </div>
    </div>
  );
}
