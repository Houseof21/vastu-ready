import { describe, it, expect } from "vitest";
import { nextActions } from "@/domain/next-actions";

const base = { replies: [], tourRequests: [], confirmedMatches: [], tasks: [], verifyCount: 0 };

describe("agent next actions", () => {
  it("is empty when nothing is waiting (no filler)", () => {
    expect(nextActions(base)).toEqual([]);
  });
  it("puts buyers waiting longest first, then tour requests, then shares, then tasks", () => {
    const r = nextActions({
      replies: [
        { wsId: "w1", client: "Chen", propertyId: "p1", at: 200, text: "Step at the door?" },
        { wsId: "w2", client: "Rivera", propertyId: "p2", at: 100, text: "" },
      ],
      tourRequests: [{ wsId: "w1", client: "Chen", propertyId: "p1", at: 150, preferred: "Saturday" }],
      confirmedMatches: [{ propertyId: "p9", client: "Rivera", address: "9 Oak", at: 300 }],
      tasks: [{ id: "t1", wsId: "w2", client: "Rivera", title: "Send letter", at: 50 }],
      verifyCount: 3,
    });
    expect(r.map((a) => a.kind)).toEqual(["reply", "reply", "tour", "share"]);
    expect(r[0]!.client).toBe("Rivera");
    expect(r[2]!.reason).toContain("not booked yet");
    expect(r[0]!.href).toBe("/workspace/w2?home=p2");
  });
  it("adds the verification queue only when there's room", () => {
    const r = nextActions({ ...base, tasks: [{ id: "t", wsId: "w", client: "C", title: "Call", at: 1 }], verifyCount: 2 });
    expect(r.map((a) => a.kind)).toEqual(["task", "verify"]);
    expect(r[1]!.title).toBe("Check 2 unconfirmed details");
  });
});
