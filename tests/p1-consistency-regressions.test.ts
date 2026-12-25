/** Regression tests for live-audit findings R-010, R-012, R-013, R-015 (synthetic data). */
import { describe, it, expect } from "vitest";
import { newWorkspace } from "@/domain/workspace";
import { clientStage, crmOf, pipelineCounts, STAGE_LABEL } from "@/domain/crm";
import { addHome, decide, normalizeWorkspace, tabCounts, AGENT_ID, PRIMARY_BUYER_ID } from "@/domain/shared-workspace";
import { reviewCandidates } from "@/domain/review";
import { buildDemoActivity } from "@/data/demo-activity";
import { seedDemoClients } from "@/lib/demo-clients";
import { formatPreferredTimes } from "@/lib/format";

describe("R-010 one client stage everywhere", () => {
  it("a workspace without a CRM record reads the same stage on every surface", () => {
    const ws = newWorkspace("ws-t", "Test client (fictional)", "Agent");
    delete (ws as { crm?: unknown }).crm;
    const stage = clientStage(ws);
    expect(stage).toBe(crmOf(ws).stage);
    expect(pipelineCounts([ws])[stage]).toBe(1);
    expect(STAGE_LABEL[stage]).toBeTruthy(); // the Clients table shows this label, never a dash
  });
});

describe("R-012 review count matches the Active homes tab", () => {
  it("a home a buyer passed isn't counted for the agent's review or Active homes", () => {
    let ws = normalizeWorkspace(newWorkspace("ws-r", "Test client (fictional)", "Agent"));
    for (const id of ["p-cardinal", "p-birchwood", "p-greystone"]) ws = addHome(ws, AGENT_ID, { kind: "catalog", propertyId: id }, 1000).ws;
    ws = decide(ws, PRIMARY_BUYER_ID, "p-greystone", "pass", 2000);
    const counts = tabCounts(ws, AGENT_ID);
    const review = reviewCandidates(ws, AGENT_ID);
    expect(counts.passed).toBe(1);
    expect(counts.all).toBe(2);
    expect(review).toHaveLength(counts.all);
    expect(review).not.toContain("p-greystone");
  });
});

describe("R-013 sample tour preference is a realistic local time", () => {
  it("is Saturday 10:00 AM local, shown as a preference", () => {
    const d = seedDemoClients("Agent");
    const tour = d.workspaces.flatMap((w) => w.tours)[0];
    expect(tour.proposedFor).toMatch(/T10:00$/);
    expect(formatPreferredTimes(tour.proposedFor)).toMatch(/Sat, .* 10:00 AM/);
  });
});

describe("R-015 sample activity is stable for a fixed anchor", () => {
  it("same anchor → identical event ids and times; refresh doesn't invent history", () => {
    const anchor = Date.UTC(2026, 11, 24, 14);
    const a = buildDemoActivity(anchor);
    const b = buildDemoActivity(anchor);
    expect(Object.keys(a.events).sort()).toEqual(Object.keys(b.events).sort());
    expect(Object.values(a.events).map((e) => e.at)).toEqual(Object.values(b.events).map((e) => e.at));
  });
  it("a different request time (old behaviour) would change ids — which is why the anchor is fixed", () => {
    const a = buildDemoActivity(Date.UTC(2026, 11, 24, 14));
    const b = buildDemoActivity(Date.UTC(2026, 11, 24, 14) + 60_000);
    const ids = (s: typeof a) => Object.keys(s.events).filter((k) => k.includes(":price:")).sort();
    expect(ids(a)).not.toEqual(ids(b));
  });
});
