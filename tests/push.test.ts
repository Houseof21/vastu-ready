import { describe, expect, it } from "vitest";
import { planPushes, pushPayload } from "@/domain/push";

describe("push planning", () => {
  const ev = [
    { id: "e1", actorId: "a", propertyId: "p1" },
    { id: "e2", actorId: "a", propertyId: "p2" },
    { id: "e3", actorId: "b", propertyId: "p1" },
  ];
  it("pushes others about the actor's new events only", () => {
    expect(planPushes(ev, "a", ["a", "b", "c", "c"], {}, new Set())).toEqual([
      { userId: "b", count: 2, eventIds: ["e1", "e2"] },
      { userId: "c", count: 2, eventIds: ["e1", "e2"] },
    ]);
  });
  it("respects mutes and already-sent events", () => {
    expect(planPushes(ev, "a", ["b"], { b: ["p1"] }, new Set(["e2"]))).toEqual([]);
  });
  it("payload carries no listing details", () => {
    const p = pushPayload("c1", 1);
    expect(p).toEqual({ title: "New activity in your home search", body: "1 new update — open to see.", url: "/workspace/c1", tag: "ws-c1" });
  });
});
