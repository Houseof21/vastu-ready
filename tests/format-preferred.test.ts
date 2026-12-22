import { describe, it, expect } from "vitest";
import { formatPreferredTimes } from "@/lib/format";

describe("formatPreferredTimes", () => {
  it("leaves free text alone", () => {
    expect(formatPreferredTimes("Saturday morning")).toBe("Saturday morning");
  });
  it("turns a stored datetime into a readable time", () => {
    const out = formatPreferredTimes("2026-12-24T10:00");
    expect(out).not.toContain("T10");
    expect(out).toMatch(/Dec/);
  });
});
