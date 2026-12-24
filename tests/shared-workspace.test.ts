import { describe, expect, it } from "vitest";
import { clientView, newWorkspace, type Workspace } from "@/domain/workspace";
import {
  AGENT_ID,
  PRIMARY_BUYER_ID,
  addComment,
  addHome,
  archiveHome,
  cancelTour,
  completeTour,
  decide,
  deleteComment,
  editComment,
  householdDisagreement,
  inTab,
  markRead,
  normalizeWorkspace,
  notificationsFor,
  participantsOf,
  rate,
  requestTour,
  safeExternalUrl,
  scheduleTour,
  setNotifyPrefs,
  setPrivateAssessment,
  sortHomes,
  tabCounts,
  unreadCounts,
} from "@/domain/shared-workspace";

const base = (): Workspace => normalizeWorkspace(newWorkspace("w1", "Priya", "Jordan"));
const withHousehold = (): Workspace =>
  normalizeWorkspace({
    ...newWorkspace("w2", "Priya", "Jordan"),
    household: { members: [{ id: "m1", name: "Priya", rules: [], shareWithAgent: true }, { id: "m2", name: "Dev", rules: [], shareWithAgent: true }] } as never,
  });

describe("shared workspace — acceptance scenario (spec §5A)", () => {
  it("buyer shares, agent responds, buyer rates and asks to see it, agent schedules a real time", () => {
    let ws = base();
    // Buyer shares a home found in Discover.
    const r1 = addHome(ws, PRIMARY_BUYER_ID, { kind: "catalog", propertyId: "p-1", note: "Love the yard" }, 1000);
    expect(r1.status).toBe("added");
    ws = r1.ws;
    expect(ws.sharedHomes[0]).toMatchObject({ source: "buyer", addedById: PRIMARY_BUYER_ID, note: "Love the yard" });
    // Agent sees it as new activity.
    expect(unreadCounts(ws, AGENT_ID).total).toBe(1);
    expect(unreadCounts(ws, PRIMARY_BUYER_ID).total).toBe(0);
    ws = markRead(ws, AGENT_ID, "p-1", 1100);
    // Agent comments and rates.
    ws = addComment(ws, AGENT_ID, "p-1", "Primary on main is confirmed, waiting on guest bedroom location", 1200, "c1");
    ws = rate(ws, AGENT_ID, "p-1", 4, 1210);
    // Buyer sees unread activity on that home's thread.
    expect(unreadCounts(ws, PRIMARY_BUYER_ID).byHome["p-1"]).toBe(2);
    ws = markRead(ws, PRIMARY_BUYER_ID, "p-1", 1300);
    expect(unreadCounts(ws, PRIMARY_BUYER_ID).total).toBe(0);
    // Buyer rates 4/5 and wants to see it.
    ws = rate(ws, PRIMARY_BUYER_ID, "p-1", 4, 1400);
    ws = decide(ws, PRIMARY_BUYER_ID, "p-1", "interested", 1401);
    ws = requestTour(ws, PRIMARY_BUYER_ID, "p-1", 1402, "t1", "Saturday morning");
    const tour = ws.tours[0];
    expect(tour.v2Status).toBe("requested");
    expect(tour.scheduledFor).toBeUndefined();
    expect(inTab(ws, ws.sharedHomes[0], AGENT_ID, "tour_requested")).toBe(true);
    expect(inTab(ws, ws.sharedHomes[0], AGENT_ID, "scheduled")).toBe(false);
    // The buyer cannot schedule; the agent confirms a real time.
    expect(() => scheduleTour(ws, PRIMARY_BUYER_ID, "t1", "2027-01-09T10:00", 1500)).toThrow(/Only the agent/);
    expect(() => scheduleTour(ws, AGENT_ID, "t1", "saturday", 1500)).toThrow(/confirmed date/);
    ws = scheduleTour(ws, AGENT_ID, "t1", "2027-01-09T10:00", 1500, "Confirmed with listing agent");
    expect(ws.tours[0]).toMatchObject({ v2Status: "scheduled", scheduledFor: "2027-01-09T10:00" });
    expect(inTab(ws, ws.sharedHomes[0], PRIMARY_BUYER_ID, "scheduled")).toBe(true);
    const buyerInbox = notificationsFor(ws, PRIMARY_BUYER_ID);
    expect(buyerInbox[0].message).toBe("Jordan scheduled a tour");
    // Ratings stay per person — never averaged into one number.
    expect(ws.sharedHomes[0].ratings).toEqual({ [AGENT_ID]: 4, [PRIMARY_BUYER_ID]: 4 });
  });

  it("pass with a reason, then undo", () => {
    let ws = addHome(base(), AGENT_ID, { kind: "catalog", propertyId: "p-2" }, 10).ws;
    ws = decide(ws, PRIMARY_BUYER_ID, "p-2", "pass", 20, ["too_small", "too_small"]);
    expect(ws.sharedHomes[0].reasons?.[PRIMARY_BUYER_ID]).toEqual(["too_small"]);
    expect(inTab(ws, ws.sharedHomes[0], PRIMARY_BUYER_ID, "passed")).toBe(true);
    ws = decide(ws, PRIMARY_BUYER_ID, "p-2", null, 30);
    expect(ws.sharedHomes[0].decisions?.[PRIMARY_BUYER_ID]).toBeUndefined();
    expect(inTab(ws, ws.sharedHomes[0], PRIMARY_BUYER_ID, "all")).toBe(true);
  });

  it("duplicate add opens the existing home instead of duplicating", () => {
    let ws = addHome(base(), AGENT_ID, { kind: "catalog", propertyId: "p-3" }, 10).ws;
    const again = addHome(ws, PRIMARY_BUYER_ID, { kind: "catalog", propertyId: "p-3" }, 20);
    expect(again.status).toBe("existing");
    expect(again.ws.sharedHomes).toHaveLength(1);
    expect(again.ws.sharedHomes[0].addedById).toBe(AGENT_ID);
    ws = addHome(ws, PRIMARY_BUYER_ID, { kind: "external", listing: { address: "12 Oak Street, Cary NC", url: "https://example.com/l/1" } }, 30).ws;
    const ext = addHome(ws, AGENT_ID, { kind: "external", listing: { address: "12 oak st cary nc" } }, 40);
    expect(ext.status).toBe("existing");
    expect(ws.sharedHomes).toHaveLength(2);
  });

  it("household members give independent feedback and disagreements surface", () => {
    let ws = withHousehold();
    expect(participantsOf(ws).map((p) => p.id)).toEqual([AGENT_ID, PRIMARY_BUYER_ID, "hh:m2"]);
    ws = addHome(ws, AGENT_ID, { kind: "catalog", propertyId: "p-4" }, 10).ws;
    ws = decide(ws, PRIMARY_BUYER_ID, "p-4", "shortlist", 20);
    ws = decide(ws, "hh:m2", "p-4", "pass", 21, ["stairs"]);
    const h = ws.sharedHomes[0];
    expect(householdDisagreement(ws, h)).toBe(true);
    // Dev's pass hides it for Dev only; Priya and the agent still see it.
    expect(inTab(ws, h, "hh:m2", "passed")).toBe(true);
    expect(inTab(ws, h, PRIMARY_BUYER_ID, "shortlist")).toBe(true);
    expect(inTab(ws, h, AGENT_ID, "passed")).toBe(false);
  });

  it("agent private assessment and notes never reach the client view", () => {
    let ws = addHome(base(), AGENT_ID, { kind: "catalog", propertyId: "p-5" }, 10).ws;
    ws = setPrivateAssessment(ws, AGENT_ID, "p-5", { rating: 2, note: "Overpriced vs comps" }, 20);
    expect(() => setPrivateAssessment(ws, PRIMARY_BUYER_ID, "p-5", { note: "x" }, 30)).toThrow();
    const cv = clientView(ws) as Record<string, unknown>;
    expect(cv.privateAssessments).toBeUndefined();
    expect(JSON.stringify(cv)).not.toContain("Overpriced");
  });
});

describe("shared workspace — rules", () => {
  it("rating edits replace their event instead of piling up notifications", () => {
    let ws = addHome(base(), AGENT_ID, { kind: "catalog", propertyId: "p-1" }, 10).ws;
    ws = rate(ws, PRIMARY_BUYER_ID, "p-1", 3, 20);
    ws = rate(ws, PRIMARY_BUYER_ID, "p-1", 4, 30);
    ws = rate(ws, PRIMARY_BUYER_ID, "p-1", 5, 40);
    expect(unreadCounts(ws, AGENT_ID).total).toBe(1);
    ws = rate(ws, PRIMARY_BUYER_ID, "p-1", null, 50);
    expect(ws.sharedHomes[0].ratings?.[PRIMARY_BUYER_ID]).toBeUndefined();
    expect(unreadCounts(ws, AGENT_ID).total).toBe(0);
  });

  it("only authors edit or delete their messages; replies need a real parent", () => {
    let ws = addHome(base(), AGENT_ID, { kind: "catalog", propertyId: "p-1" }, 10).ws;
    ws = addComment(ws, PRIMARY_BUYER_ID, "p-1", "Is the yard fenced?", 20, "c1");
    expect(() => editComment(ws, AGENT_ID, "p-1", "c1", "hacked", 30)).toThrow(/own/);
    expect(() => addComment(ws, AGENT_ID, "p-1", "reply", 30, "c2", "nope")).toThrow();
    ws = addComment(ws, AGENT_ID, "p-1", "Checking with the listing agent", 30, "c2", "c1");
    ws = editComment(ws, PRIMARY_BUYER_ID, "p-1", "c1", "Is the back yard fenced?", 40);
    expect(ws.sharedHomes[0].thread?.[0]).toMatchObject({ text: "Is the back yard fenced?", editedAt: 40 });
    ws = deleteComment(ws, PRIMARY_BUYER_ID, "p-1", "c1", 50);
    expect(ws.sharedHomes[0].thread?.[0]).toMatchObject({ text: "", deletedAt: 50 });
    expect(() => addComment(ws, AGENT_ID, "p-1", "   ", 60, "c3")).toThrow();
  });

  it("tours: one open request per home, cancel keeps history, only scheduled tours complete", () => {
    let ws = addHome(base(), AGENT_ID, { kind: "catalog", propertyId: "p-1" }, 10).ws;
    ws = requestTour(ws, AGENT_ID, "p-1", 20, "t1");
    expect(ws.tours[0].v2Status).toBe("suggested");
    expect(() => requestTour(ws, PRIMARY_BUYER_ID, "p-1", 21, "t2")).toThrow(/already open/);
    expect(() => completeTour(ws, AGENT_ID, "t1", 22)).toThrow();
    ws = cancelTour(ws, PRIMARY_BUYER_ID, "t1", 30, "Found another");
    expect(ws.tours[0].v2Status).toBe("cancelled");
    expect(ws.tours[0].history?.map((h) => h.to)).toEqual(["suggested", "cancelled"]);
    expect(() => scheduleTour(ws, AGENT_ID, "t1", "2027-01-09T10:00", 40)).toThrow(/closed/);
    ws = requestTour(ws, PRIMARY_BUYER_ID, "p-1", 50, "t3");
    ws = scheduleTour(ws, AGENT_ID, "t3", "2027-01-09T10:00", 60);
    ws = scheduleTour(ws, AGENT_ID, "t3", "2027-01-10T14:00", 70);
    expect(notificationsFor(ws, PRIMARY_BUYER_ID)[0].message).toBe("Jordan rescheduled a tour");
    ws = completeTour(ws, AGENT_ID, "t3", 80);
    expect(ws.tours[1].v2Status).toBe("completed");
  });

  it("only the agent archives; buyers use pass", () => {
    let ws = addHome(base(), AGENT_ID, { kind: "catalog", propertyId: "p-1" }, 10).ws;
    expect(() => archiveHome(ws, PRIMARY_BUYER_ID, "p-1", true, 20)).toThrow(/Pass/);
    ws = archiveHome(ws, AGENT_ID, "p-1", true, 20);
    expect(inTab(ws, ws.sharedHomes[0], PRIMARY_BUYER_ID, "passed")).toBe(true);
    ws = archiveHome(ws, AGENT_ID, "p-1", false, 30);
    expect(inTab(ws, ws.sharedHomes[0], PRIMARY_BUYER_ID, "all")).toBe(true);
  });

  it("muting a home removes it from notifications", () => {
    let ws = addHome(base(), AGENT_ID, { kind: "catalog", propertyId: "p-1" }, 10).ws;
    ws = setNotifyPrefs(ws, PRIMARY_BUYER_ID, { muted: ["p-1"] });
    expect(unreadCounts(ws, PRIMARY_BUYER_ID).total).toBe(0);
    expect(ws.notifyPrefs?.[PRIMARY_BUYER_ID]?.email).toBe(false);
  });

  it("external links: http(s) only, stored as reference", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeExternalUrl("https://example.com/x")).toBe("https://example.com/x");
    const r = addHome(base(), PRIMARY_BUYER_ID, { kind: "external", listing: { address: "9 Elm Ct, Apex", url: "javascript:x" } }, 1);
    expect(r.ws.sharedHomes[0].external).toEqual({ address: "9 Elm Ct, Apex", url: undefined });
    expect(() => addHome(base(), PRIMARY_BUYER_ID, { kind: "external", listing: { address: "x" } }, 1)).toThrow();
  });

  it("non-participants can't act", () => {
    const ws = addHome(base(), AGENT_ID, { kind: "catalog", propertyId: "p-1" }, 10).ws;
    expect(() => rate(ws, "stranger", "p-1", 5, 20)).toThrow(/participant/);
  });

  it("normalises legacy workspaces without inventing activity", () => {
    const legacy: Workspace = {
      ...newWorkspace("w9", "Ana", "Sam"),
      sharedHomes: [{ propertyId: "p-1", addedBy: "realtor", at: 5, comments: [{ id: "c", by: "client", authorName: "Ana", text: "hi", at: 9 }], reactions: { client: "love", realtor: "pass" } }],
      tours: [{ id: "t", propertyId: "p-1", by: "client", proposedFor: "2027-01-01T10:00", status: "confirmed", at: 6 }],
    };
    const ws = normalizeWorkspace(legacy);
    expect(ws.sharedHomes[0].decisions).toEqual({ [PRIMARY_BUYER_ID]: "shortlist", [AGENT_ID]: "pass" });
    expect(ws.sharedHomes[0].thread?.[0].authorId).toBe(PRIMARY_BUYER_ID);
    expect(ws.tours[0]).toMatchObject({ v2Status: "scheduled", scheduledFor: "2027-01-01T10:00" });
    expect(ws.events).toEqual([]);
    expect(normalizeWorkspace(ws)).toBe(ws);
  });

  it("tab counts and sorting keep shared time and listed time separate", () => {
    let ws = base();
    ws = addHome(ws, AGENT_ID, { kind: "catalog", propertyId: "a" }, 10).ws;
    ws = addHome(ws, AGENT_ID, { kind: "catalog", propertyId: "b" }, 20).ws;
    ws = addComment(ws, PRIMARY_BUYER_ID, "a", "?", 30, "c1");
    expect(tabCounts(ws, PRIMARY_BUYER_ID)).toMatchObject({ all: 2, feedback: 2 });
    expect(sortHomes(ws.sharedHomes, "activity").map((h) => h.propertyId)).toEqual(["a", "b"]);
    expect(sortHomes(ws.sharedHomes, "shared").map((h) => h.propertyId)).toEqual(["b", "a"]);
    const listed = (id: string) => (id === "a" ? 500 : undefined);
    expect(sortHomes(ws.sharedHomes, "listed", listed).map((h) => h.propertyId)).toEqual(["a", "b"]);
  });
});

describe("safeExternalUrl hardening (links are stored, never fetched)", () => {
  it("keeps ordinary public listing links", () => {
    expect(safeExternalUrl("https://www.example.com/homedetails/123")).toBe("https://www.example.com/homedetails/123");
    expect(safeExternalUrl("  http://listings.example.org/a?b=1 ")).toBe("http://listings.example.org/a?b=1");
  });
  it("rejects other schemes, credentials and local/private hosts", () => {
    for (const bad of [
      "javascript:alert(1)", "data:text/html,x", "ftp://example.com/x", "file:///etc/passwd",
      "https://user:pass@example.com/", "http://localhost:3000/x", "http://intranet/x", "http://printer.local/",
      "http://127.0.0.1/", "http://10.0.0.5/", "http://172.20.1.1/", "http://192.168.1.10/", "http://169.254.169.254/latest",
      "http://[::1]/", "http://[fd00::1]/", "http://[::ffff:127.0.0.1]/", "not a url",
    ]) expect(safeExternalUrl(bad), bad).toBeUndefined();
  });
});
