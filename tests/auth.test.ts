import { describe, it, expect } from "vitest";
import { isValidEmail, validateCredentials, MIN_PASSWORD_LENGTH } from "@/domain/auth";

describe("isValidEmail", () => {
  it("accepts well-formed addresses and trims", () => {
    expect(isValidEmail("you@example.com")).toBe(true);
    expect(isValidEmail("  a.b@sub.domain.co  ")).toBe(true);
  });
  it("rejects malformed addresses", () => {
    for (const bad of ["", "nope", "a@b", "a @b.com", "a@b c.com", "@x.com"]) {
      expect(isValidEmail(bad)).toBe(false);
    }
  });
});

describe("validateCredentials", () => {
  it("passes a valid email + long-enough password", () => {
    expect(validateCredentials("you@example.com", "supersecret", { requirePassword: true })).toEqual({ ok: true });
  });

  it("flags a bad email first", () => {
    const r = validateCredentials("nope", "whatever123", { requirePassword: true });
    expect(r).toMatchObject({ ok: false, field: "email" });
  });

  it("flags a short password when required", () => {
    const r = validateCredentials("you@example.com", "short", { requirePassword: true });
    expect(r).toMatchObject({ ok: false, field: "password" });
    expect((r as { message: string }).message).toContain(String(MIN_PASSWORD_LENGTH));
  });

  it("ignores password length for magic-link (requirePassword false)", () => {
    expect(validateCredentials("you@example.com", "", { requirePassword: false })).toEqual({ ok: true });
  });
});
