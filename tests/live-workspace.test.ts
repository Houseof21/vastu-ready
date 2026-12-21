import { describe, expect, it } from "vitest";
import { liveToWorkspace, type LiveRows } from "@/domain/live-workspace";
import { clientView } from "@/domain/workspace";
import { AGENT_ID, PRIMARY_BUYER_ID, unreadCounts, inTab } from "@/domain/shared-workspace";

const T = (m: number) => new Date(Date.UTC(2026, 11, 1, 12, m)).toISOString();
const rows = (over: Partial<LiveRows> = {}): LiveRows => ({
  client: { id: "c1", display_name: "Rivera" },
  me: "u-buyer",
  myRole: "member",
  members: [{ user_id: "u-co", role: "household" }, { user_id: "u-buyer", role: "buyer" }],
  homes: [{ property_id: "p-1", added_by: "u-agent", added_at: T(0), source: "agent", note: null, external_address: null, external_url: null, archived_at: null, last_activity_at: T(5) }],
  ratings: [{ property_id: "p-1", user_id: "u-buyer", rating: 4 }, { property_id: "p-1", user_id: "u-agent", rating: 3 }],
  reactions: [{ property_id: "p-1", user_id: "u-co", reaction: "pass", pass_reasons: ["stairs"] }],
  comments: [{ id: "c-1", property_id: "p-1", author_id: "u-agent", body: "Roof is 2019", created_at: T(2), parent_id: null, edited_at: null, deleted_at: null }],
  tours: [{ id: "t-1", property_id: "p-1", requested_by: "u-buyer", status: "requested", scheduled_for: null, preferred_times: "Sat", created_at: T(3) }],
  tourEvents: [{ tour_id: "t-1", by_user: "u-buyer", to_status: "requested", scheduled_for: null, note: null, at: T(3) }],
  events: [
    { id: "added:p-1", type: "home_added", actor_id: "u-agent", property_id: "p-1", ref_id: null, at: T(0) },
    { id: "comment:c-1", type: "commented", actor_id: "u-agent", property_id: "p-1", ref_id: "c-1", at: T(2) },
  ],
  reads: [{ scope: "p-1", read_at: T(1) }],
  prefs: null,
  assessments: [{ property_id: "p-1", rating: 2, note: "private", updated_at: T(4) }],
  ...over,
});

describe("live rows → shared workspace", () => {
  it("maps identities without inventing names", () => {
    const { ws, me } = liveToWorkspace(rows());
    expect(me).toBe(PRIMARY_BUYER_ID);
    expect(ws.participants?.map((p) => [p.id, p.name])).toEqual([
      [AGENT_ID, "Your agent"],
      [PRIMARY_BUYER_ID, "You"],
      ["hh:u-co", "Household member 2"],
    ]);
    const h = ws.sharedHomes[0];
    expect(h.ratings).toEqual({ [PRIMARY_BUYER_ID]: 4, [AGENT_ID]: 3 });
    expect(h.decisions).toEqual({ "hh:u-co": "pass" });
    expect(h.thread?.[0]).toMatchObject({ authorId: AGENT_ID, authorName: "Your agent" });
    expect(ws.tours[0]).toMatchObject({ v2Status: "requested", scheduledFor: undefined, preferredTimes: "Sat" });
  });

  it("uses the user's own read cursor for unread counts", () => {
    const { ws, me } = liveToWorkspace(rows());
    expect(unreadCounts(ws, me).total).toBe(1);
    expect(inTab(ws, ws.sharedHomes[0], me, "tour_requested")).toBe(true);
  });

  it("drops agent assessments for members even if rows leak in", () => {
    const { ws } = liveToWorkspace(rows());
    expect(ws.privateAssessments).toBeUndefined();
    const agent = liveToWorkspace(rows({ me: "u-agent", myRole: "agent" }));
    expect(agent.me).toBe(AGENT_ID);
    expect(agent.ws.privateAssessments?.["p-1"]?.note).toBe("private");
    expect(JSON.stringify(clientView(agent.ws))).not.toContain("private");
  });

  it("maps legacy confirmed tours to scheduled and deleted comments to markers", () => {
    const { ws } = liveToWorkspace(
      rows({
        tours: [{ id: "t-2", property_id: "p-1", requested_by: "u-buyer", status: "confirmed", scheduled_for: T(30), preferred_times: null, created_at: T(3) }],
        comments: [{ id: "c-2", property_id: "p-1", author_id: "u-buyer", body: "", created_at: T(2), parent_id: null, edited_at: null, deleted_at: T(9) }],
      }),
    );
    expect(ws.tours[0].v2Status).toBe("scheduled");
    expect(ws.sharedHomes[0].thread?.[0]).toMatchObject({ text: "", deletedAt: Date.parse(T(9)) });
  });
});
