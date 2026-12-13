/**
 * Pure credential validation shared by the auth UI. No network, no secrets —
 * just the client-side shape checks before a request is attempted. The real
 * authority is Supabase; this only catches obvious mistakes early.
 */

export type CredentialField = "email" | "password";

export type CredentialCheck =
  | { ok: true }
  | { ok: false; field: CredentialField; message: string };

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const MIN_PASSWORD_LENGTH = 8;

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim());
}

/**
 * Validate an email and (optionally) a password. `requirePassword` is false for
 * magic-link sign-in, which needs only an email.
 */
export function validateCredentials(
  email: string,
  password: string,
  opts: { requirePassword: boolean },
): CredentialCheck {
  if (!isValidEmail(email)) {
    return { ok: false, field: "email", message: "Enter a valid email address." };
  }
  if (opts.requirePassword && password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      field: "password",
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  }
  return { ok: true };
}
