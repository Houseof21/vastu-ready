"use client";

import * as React from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/env";

/**
 * Auth context over the existing Supabase client. When Supabase isn't
 * configured, `configured` is false and every action is a no-op returning an
 * honest message — the credential-free demo keeps working unchanged.
 *
 * Only the browser (publishable anon) client is used here; no secret ever
 * reaches this provider.
 */

export type AuthUser = { id: string; email: string | null };

export type AuthResult = {
  ok: boolean;
  error?: string;
  /** Sign-up only: account created but email confirmation is required. */
  needsConfirmation?: boolean;
  /** Magic-link / passwordless: a link was emailed. */
  emailed?: boolean;
};

type AuthContextValue = {
  configured: boolean;
  user: AuthUser | null;
  loading: boolean;
  signInPassword: (email: string, password: string) => Promise<AuthResult>;
  signUpPassword: (email: string, password: string) => Promise<AuthResult>;
  signInMagicLink: (email: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
};

const NOT_CONFIGURED: AuthResult = {
  ok: false,
  error: "Accounts aren't enabled in this build. Set the Supabase keys to turn on sign-in.",
};

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const configured = isSupabaseConfigured();
  // One stable client for the life of the provider.
  const supabase = React.useMemo(() => getBrowserSupabase(), []);
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [loading, setLoading] = React.useState(configured);

  React.useEffect(() => {
    // When unconfigured, `loading` already starts false (see useState init).
    if (!supabase) return;
    let active = true;
    // Authoritative initial read (validates the token, unlike getSession).
    void supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUser(data.user ? { id: data.user.id, email: data.user.email ?? null } : null);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ? { id: session.user.id, email: session.user.email ?? null } : null);
      setLoading(false);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase]);

  const redirectTo = () =>
    typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : undefined;

  const value = React.useMemo<AuthContextValue>(
    () => ({
      configured,
      user,
      loading,
      async signInPassword(email, password) {
        if (!supabase) return NOT_CONFIGURED;
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        return error ? { ok: false, error: error.message } : { ok: true };
      },
      async signUpPassword(email, password) {
        if (!supabase) return NOT_CONFIGURED;
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: redirectTo() },
        });
        if (error) return { ok: false, error: error.message };
        // When email confirmation is on, there's no session yet.
        return { ok: true, needsConfirmation: !data.session };
      },
      async signInMagicLink(email) {
        if (!supabase) return NOT_CONFIGURED;
        const { error } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: { emailRedirectTo: redirectTo() },
        });
        return error ? { ok: false, error: error.message } : { ok: true, emailed: true };
      },
      async signOut() {
        if (!supabase) return;
        await supabase.auth.signOut();
      },
    }),
    [configured, user, loading, supabase],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}
