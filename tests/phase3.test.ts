import { describe, it, expect } from "vitest";
import { clientSignals, moveStage, newCrm, pipelineCounts, crmOf } from "@/domain/crm";
import { LeadInput, makeRateLimiter } from "@/domain/leads";
import { clientView, newWorkspace } from "@/domain/workspace";

const NOW = Date.UTC(2026, 11, 18);
const DAY = 86_400_000;

describe("pipeline", () => {
  it("records every stage move and ignores no-ops", () => {
    let c = newCrm(NOW);
    c = moveStage(c, "active", NOW + 1);
    c = moveStage(c, "active", NOW + 2);
    c = moveStage(c, "touring", NOW + 3);
    expect(c.history.map((h) => h.to)).toEqual(["lead", "active", "touring"]);
  });
  it("signals come from real activity", () => {
    const ws = newWorkspace("w", "Rivera", "Agent");
    ws.crm = moveStage(newCrm(NOW - 30 * DAY), "active", NOW - 30 * DAY);
    ws.sharedHomes = [{ propertyId: "p", addedBy: "realtor", at: NOW - 20 * DAY, reactions: {}, comments: [{ id: "c", by: "client", authorName: "R", text: "?", at: NOW - 20 * DAY }] }];
    ws.tours = [{ id: "t", propertyId: "p", by: "client", proposedFor: "2026-12-20T10:00", status: "proposed", at: NOW }];
    const s = clientSignals(ws, { now: NOW, hasProfile: false });
    expect(s.map((x) => x.kind)).toEqual(["unanswered_message", "tour_request", "no_profile", "stale_contact"]);
    expect(s.find((x) => x.kind === "stale_contact")?.text).toBe("No contact in 20 days");
  });
  it("counts by stage; default stage is lead", () => {
    const a = newWorkspace("a", "A", "x");
    const b = newWorkspace("b", "B", "x");
    b.crm = moveStage(newCrm(NOW), "offer", NOW);
    expect(crmOf(a).stage).toBe("lead");
    const c = pipelineCounts([a, b]);
    expect(c.lead).toBe(1);
    expect(c.offer).toBe(1);
  });
  it("the CRM record never reaches the client view", () => {
    const ws = newWorkspace("w", "R", "A");
    ws.crm = newCrm(NOW, "agent_page");
    expect("crm" in clientView(ws)).toBe(false);
    expect("realtorPrivateNotes" in clientView(ws)).toBe(false);
  });
});

describe("lead capture validation", () => {
  const base = { slug: "jane-agent", name: "Sam", email: "sam@example.com", consent: true as const };
  it("requires explicit consent, a valid email and an empty honeypot", () => {
    expect(LeadInput.safeParse(base).success).toBe(true);
    expect(LeadInput.safeParse({ ...base, consent: false }).success).toBe(false);
    expect(LeadInput.safeParse({ ...base, email: "nope" }).success).toBe(false);
    expect(LeadInput.safeParse({ ...base, website: "spam.example" }).success).toBe(false);
    expect(LeadInput.safeParse({ ...base, slug: "../admin" }).success).toBe(false);
    expect(LeadInput.safeParse({ ...base, name: "x".repeat(200) }).success).toBe(false);
  });
  it("rate-limits per key within a window", () => {
    const rl = makeRateLimiter(2, 60_000);
    expect([rl("ip", 0), rl("ip", 1), rl("ip", 2)]).toEqual([true, true, false]);
    expect(rl("other", 3)).toBe(true);
    expect(rl("ip", 60_001)).toBe(true);
  });
});

import { planTeamMigration } from "@/domain/team-migration";
import { emptySavedSearch } from "@/domain/search";
describe("team migration plan", () => {
  it("maps clients, latest criteria (legacy migrated), stage and private notes", () => {
    const ws = newWorkspace("w1", "Rivera", "A");
    ws.realtorPrivateNotes = [{ id: "n", text: "pre-approved 900k", at: 1 }];
    ws.crm = moveStage(newCrm(1), "touring", 2);
    const s = { ...emptySavedSearch("s1"), workspaceId: "w1", hard: { maxBudget: 900_000, minBeds: 4, minBaths: null, minSqft: null, minLotAcres: null, maxDriveMinutes: null, acceptableFacings: [] } };
    const [p] = planTeamMigration([ws], [s]);
    expect(p).toMatchObject({ name: "Rivera", stage: "touring", notes: ["pre-approved 900k"] });
    expect(p.criteria?.rules.map((r) => r.field).sort()).toEqual(["beds", "price"]);
    expect(planTeamMigration([newWorkspace("w2", "X", "A")], [])[0].criteria).toBeNull();
  });
});
