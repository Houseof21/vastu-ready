import { describe, it, expect } from "vitest";
import { activeHref, allItems, isAgentOnlyPath, navFor } from "@/components/shell/nav-config";

describe("navigation context", () => {
  it("highlights exactly one item, the most specific match", () => {
    const agent = allItems(navFor("realtor").groups);
    expect(activeHref("/workspace/ws-1", agent)).toBe("/clients");
    expect(activeHref("/property/p-1", agent)).toBe("/feed");
    expect(activeHref("/report/p-1", agent)).toBe("/analyze");
    expect(activeHref("/pricing", agent)).toBe("/settings");
    expect(activeHref("/nowhere", agent)).toBeNull();
    const buyer = allItems(navFor("buyer").groups);
    expect(activeHref("/workspace/ws-1", buyer)).toBe("/home");
    expect(activeHref("/search", buyer)).toBe("/feed");
  });
  it("marks agent-only areas but leaves shared ones open to buyers", () => {
    for (const p of ["/dashboard", "/hot-sheet", "/clients", "/verify/x", "/pipeline", "/growth"]) expect(isAgentOnlyPath(p)).toBe(true);
    for (const p of ["/home", "/workspace/ws-1", "/tours", "/inbox", "/feed", "/team/clients/c1", "/dashboardx"]) expect(isAgentOnlyPath(p)).toBe(false);
  });
});
