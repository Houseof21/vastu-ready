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

import { parseSearchText } from "@/domain/nl-search";
describe("R-021 the brief's example request parses into typed criteria", () => {
  const r = parseSearchText("Cary or Apex under $850k, primary and another bedroom downstairs, 3-car garage, east or NE required, no private pool, new in 48h");
  const rule = (f: string) => r.criteria.rules.find((x) => x.field === f);
  it("areas OR, price cap, garage, facing OR (required), private pool avoided, 48h window", () => {
    expect(rule("city")?.test).toEqual({ kind: "oneOf", values: ["Cary", "Apex"] });
    expect(rule("price")?.test).toEqual({ kind: "range", max: 850000 });
    expect(rule("garageSpaces")?.test).toEqual({ kind: "range", min: 3 });
    expect(rule("facing")).toMatchObject({ mode: "required", test: { kind: "oneOf", values: ["E", "NE"] } });
    expect(rule("privatePool")).toMatchObject({ mode: "avoid" });
    expect(r.criteria.activityWindowHours).toBe(48);
  });
  it("facing alone doesn't switch Vastu on", () => {
    expect(r.criteria.vastuEnabled).toBe(false);
  });
  it("'downstairs' asks which level before applying main-level rules", () => {
    expect(r.clarifications.map((c) => c.id)).toContain("level");
    expect(rule("bedroomsMain")).toBeUndefined();
  });
  it("words ending in a direction letter don't read as facing", () => {
    expect(parseSearchText("a house facing a park").criteria.rules.find((x) => x.field === "facing")).toBeUndefined();
  });
});

import { prefillFromCriteria } from "@/domain/intake";
describe("R-021 describe-it prefill", () => {
  it("fills only what the text stated", () => {
    const r = parseSearchText("Cary or Apex under $850k, 3-car garage, east or NE required, no private pool");
    const { patch, filled } = prefillFromCriteria(r.criteria);
    expect(patch).toMatchObject({ areas: ["Cary", "Apex"], budgetMax: 850000, garageMin: 3, garageNeed: "required", pool: "never", facing: { values: ["E", "NE"], need: "required" } });
    expect(patch.bedsMin).toBeUndefined();
    expect(filled).toContain("No private pool");
  });
});
