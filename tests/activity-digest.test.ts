import { describe, expect, it } from "vitest";
import { buildDigests, digestEmail, DIGEST_QUIET_MS } from "@/domain/activity-digest";

const now = 10_000_000;
const old = now - DIGEST_QUIET_MS - 1;
const ev = (o: Partial<{ clientId: string; actorId: string; propertyId: string | null; at: number }> = {}) => ({ clientId: "c1", actorId: "agent", propertyId: "p1", at: old, ...o });
const pref = { userId: "u1", clientId: "c1", email: true, muted: [] as string[] };

describe("workspace activity digest", () => {
  it("emails only opted-in users about others' unread activity", () => {
    expect(buildDigests([ev(), ev({ propertyId: "p2" })], [pref], [], [], now)).toEqual([{ userId: "u1", clientId: "c1", count: 2, newestAt: old }]);
    expect(buildDigests([ev()], [{ ...pref, email: false }], [], [], now)).toEqual([]);
    expect(buildDigests([ev({ actorId: "u1" })], [pref], [], [], now)).toEqual([]);
  });
  it("respects read cursors, mutes, previous sends and a quiet period", () => {
    expect(buildDigests([ev()], [pref], [{ userId: "u1", clientId: "c1", scope: "p1", readAt: old }], [], now)).toEqual([]);
    expect(buildDigests([ev()], [{ ...pref, muted: ["p1"] }], [], [], now)).toEqual([]);
    expect(buildDigests([ev()], [pref], [], [{ userId: "u1", clientId: "c1", lastEventAt: old }], now)).toEqual([]);
    expect(buildDigests([ev({ at: now - 1000 })], [pref], [], [], now)).toEqual([]);
  });
  it("email has a count and link, never listing details", () => {
    const m = digestEmail({ userId: "u1", clientId: "c<1>", count: 3, newestAt: 1 }, "https://app.example/", "Vastu Ready");
    expect(m.subject).toBe("3 new updates in your shared home search");
    expect(m.html).toContain("https://app.example/workspace/c%3C1%3E");
    expect(m.html).not.toContain("<1>");
  });
});
