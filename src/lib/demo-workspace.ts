import { newWorkspace, type Workspace } from "@/domain/workspace";
import { DEMO_PROPERTIES } from "@/data/demo";
import { AGENT_ID, PRIMARY_BUYER_ID, addComment, addHome, decide, markRead, normalizeWorkspace, rate, requestTour } from "@/domain/shared-workspace";

/**
 * A clearly labelled demo shared workspace (fictional homes, sample names) so the
 * buyer–agent workflow is reviewable without accounts. Built with the same
 * reducers the app uses, so the activity it shows is internally consistent.
 */
export function seedDemoWorkspace(realtorName = "Your Agent", clientName = "Sample Client"): Workspace {
  const id = `ws-demo-${Date.now().toString(36)}`;
  const now = Date.now();
  const at = (minsAgo: number) => now - minsAgo * 60_000;
  const [a, b, c] = DEMO_PROPERTIES.slice(0, 3).map((p) => p.id);
  let ws = normalizeWorkspace(newWorkspace(id, clientName, realtorName));
  ws = addHome(ws, AGENT_ID, { kind: "catalog", propertyId: a!, note: "Matches your must-haves; facing still to confirm." }, at(300)).ws;
  ws = addHome(ws, PRIMARY_BUYER_ID, { kind: "catalog", propertyId: b!, note: "Saw this one online — thoughts?" }, at(240)).ws;
  ws = addHome(ws, AGENT_ID, { kind: "catalog", propertyId: c! }, at(200)).ws;
  ws = addComment(ws, AGENT_ID, a!, "Primary bedroom on main is confirmed. Waiting on the guest bedroom location.", at(180), "seed-c1");
  ws = markRead(ws, AGENT_ID, "all", at(170));
  ws = rate(ws, PRIMARY_BUYER_ID, a!, 5, at(120));
  ws = decide(ws, PRIMARY_BUYER_ID, a!, "shortlist", at(119));
  ws = addComment(ws, PRIMARY_BUYER_ID, a!, "Love the lot. Can we see it this weekend?", at(118), "seed-c2", "seed-c1");
  ws = requestTour(ws, PRIMARY_BUYER_ID, a!, at(117), "seed-t1", "Saturday afternoon");
  ws = rate(ws, PRIMARY_BUYER_ID, b!, 3, at(90));
  ws = decide(ws, PRIMARY_BUYER_ID, b!, "interested", at(89));
  ws = decide(ws, PRIMARY_BUYER_ID, c!, "pass", at(60), ["too_small"]);
  ws = markRead(ws, PRIMARY_BUYER_ID, "all", at(55));
  ws = rate(ws, AGENT_ID, a!, 4, at(30));
  ws.tasks = [
    { id: "k1", title: "Send pre-approval letter", done: false, by: "realtor", at: at(160) },
    { id: "k2", title: "Confirm Saturday tour time with listing agent", done: false, by: "realtor", at: at(110) },
  ];
  ws.realtorPrivateNotes = [{ id: "p1", text: "Sample note: prefers to stay under $800k. Flexible on commute.", at: at(150) }];
  return ws;
}
