import { describe, it, expect } from "vitest";
import { addHome, decide, rate, AGENT_ID, PRIMARY_BUYER_ID, normalizeWorkspace } from "@/domain/shared-workspace";
import { newWorkspace } from "@/domain/workspace";
import { back, currentId, includeNew, newSinceStart, progress, record, resumeSession, reviewCandidates, startSession, undo } from "@/domain/review";

const B = PRIMARY_BUYER_ID;
function ws3() {
  let ws = normalizeWorkspace(newWorkspace("ws1", "Client", "Agent"));
  ws = addHome(ws, AGENT_ID, { kind: "catalog", propertyId: "a" }, 100).ws;
  ws = addHome(ws, AGENT_ID, { kind: "catalog", propertyId: "b" }, 200).ws;
  ws = addHome(ws, B, { kind: "catalog", propertyId: "c" }, 300).ws;
  return ws;
}
const step = (action: "pass" | "maybe" | "shortlist" | "see" | "skip") => ({ action, prevDecision: null, prevReasons: [], prevRating: null, at: 1 });

describe("review mode queue", () => {
  it("queues homes without this person's decision, newest shared first; a rating alone isn't a decision", () => {
    let ws = ws3();
    ws = rate(ws, B, "a", 4, 400);
    ws = decide(ws, B, "b", "shortlist", 401);
    expect(reviewCandidates(ws, B)).toEqual(["c", "a"]);
    // the agent's own decisions are separate from the buyer's
    expect(reviewCandidates(ws, AGENT_ID)).toEqual(["c", "b", "a"]);
  });
  it("only moves forward when the person acts, and reports real progress", () => {
    let s = startSession(ws3(), B, 0);
    expect(progress(s)).toEqual({ done: 0, total: 3, remaining: 3, caughtUp: false });
    expect(currentId(s)).toBe("c");
    s = record(s, step("maybe"));
    s = record(s, step("skip"));
    expect(currentId(s)).toBe("a");
    expect(progress(s).remaining).toBe(1);
    s = record(s, step("pass"));
    expect(progress(s).caughtUp).toBe(true);
    expect(currentId(s)).toBeNull();
  });
  it("new arrivals don't reorder the current queue; they're added only on request", () => {
    let ws = ws3();
    const s = startSession(ws, B, 0);
    ws = addHome(ws, AGENT_ID, { kind: "catalog", propertyId: "d" }, 500).ws;
    expect(newSinceStart(s, ws)).toEqual(["d"]);
    expect(s.queue).toEqual(["c", "b", "a"]);
    expect(includeNew(s, ws).queue).toEqual(["c", "b", "a", "d"]);
  });
  it("undo returns to the exact card and hands back what to restore", () => {
    let s = startSession(ws3(), B, 0);
    s = record(s, { action: "shortlist", prevDecision: "interested", prevReasons: [], prevRating: 3, at: 1 });
    s = record(s, step("pass"));
    const u = undo(s);
    expect(u.step?.propertyId).toBe("b");
    expect(currentId(u.session)).toBe("b");
    const u2 = undo(u.session);
    expect(u2.step).toMatchObject({ propertyId: "c", prevDecision: "interested", prevRating: 3 });
    expect(undo(u2.session).step).toBeNull();
    expect(currentId(back(record(startSession(ws3(), B, 0), step("skip"))))).toBe("c");
  });
  it("resumes a saved session after reload, ignoring sessions for other people or removed homes", () => {
    const ws = ws3();
    const saved = record(record(startSession(ws, B, 0), step("maybe")), step("pass"));
    const json = JSON.parse(JSON.stringify(saved));
    expect(currentId(resumeSession(json, ws, B, 9))).toBe("a");
    expect(resumeSession(json, ws, AGENT_ID, 9).pos).toBe(0);
    const fewer = { ...ws, sharedHomes: ws.sharedHomes.filter((h) => h.propertyId !== "c") };
    const r = resumeSession(json, fewer, B, 9);
    expect(r.queue).toEqual(["b", "a"]);
    expect(currentId(r)).toBe("a");
    expect(resumeSession("garbage", ws, B, 9).queue).toEqual(["c", "b", "a"]);
  });
});
