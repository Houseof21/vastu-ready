import type { Workspace } from "./workspace";

/**
 * Client pipeline (agent CRM). Stages move only by explicit agent action; every
 * move is recorded. Priority signals come from real workspace activity — never
 * inferred "intent" scores.
 */

export const STAGES = ["lead", "active", "shortlist", "touring", "offer", "under_contract", "closed", "archived"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  lead: "Lead",
  active: "Active buyer",
  shortlist: "Qualified shortlist",
  touring: "Touring",
  offer: "Offer",
  under_contract: "Under contract",
  closed: "Closed",
  archived: "Archived",
};

export type CrmRecord = {
  stage: Stage;
  leadSource: string | null;
  consent: { contact: boolean; at: number | null; text: string | null };
  history: { from: Stage | null; to: Stage; at: number }[];
  lastContactAt: number | null;
};

export const newCrm = (at: number, leadSource: string | null = null): CrmRecord => ({
  stage: "lead",
  leadSource,
  consent: { contact: false, at: null, text: null },
  history: [{ from: null, to: "lead", at }],
  lastContactAt: null,
});

export function crmOf(ws: Workspace): CrmRecord {
  return ws.crm ?? newCrm(ws.createdAt);
}

/** The one client lifecycle stage every table, board and workspace reads. */
export function clientStage(ws: Workspace): Stage {
  return crmOf(ws).stage;
}

export function moveStage(c: CrmRecord, to: Stage, at: number): CrmRecord {
  if (c.stage === to) return c;
  return { ...c, stage: to, history: [...c.history, { from: c.stage, to, at }] };
}

export type Signal = { kind: "unanswered_message" | "tour_request" | "stale_contact" | "open_tasks" | "no_profile"; text: string; weight: number };

const DAY = 86_400_000;

/** Real-signal next steps for a client (sorted, most important first). */
export function clientSignals(ws: Workspace, ctx: { now: number; hasProfile: boolean }): Signal[] {
  const c = crmOf(ws);
  const out: Signal[] = [];
  const unanswered = ws.sharedHomes.filter((h) => {
    const lc = Math.max(0, ...h.comments.filter((x) => x.by === "client").map((x) => x.at));
    const la = Math.max(0, ...h.comments.filter((x) => x.by === "realtor").map((x) => x.at));
    return lc > la;
  }).length;
  if (unanswered) out.push({ kind: "unanswered_message", text: `${unanswered} unanswered client message${unanswered > 1 ? "s" : ""}`, weight: 5 });
  const requested = ws.tours.filter((t) => t.status === "proposed" && t.by === "client").length;
  if (requested) out.push({ kind: "tour_request", text: `${requested} tour request${requested > 1 ? "s" : ""} to schedule`, weight: 4 });
  const open = ws.tasks.filter((t) => !t.done).length;
  if (open) out.push({ kind: "open_tasks", text: `${open} open task${open > 1 ? "s" : ""}`, weight: 2 });
  if (!ctx.hasProfile && c.stage !== "closed" && c.stage !== "archived") out.push({ kind: "no_profile", text: "No search profile yet", weight: 3 });
  const active = !["closed", "archived", "lead"].includes(c.stage);
  const lastTouch = Math.max(c.lastContactAt ?? 0, ...ws.sharedHomes.flatMap((h) => h.comments.map((x) => x.at)));
  if (active && (lastTouch === 0 || ctx.now - lastTouch > 14 * DAY))
    out.push({ kind: "stale_contact", text: lastTouch ? `No contact in ${Math.floor((ctx.now - lastTouch) / DAY)} days` : "No contact logged yet", weight: 3 });
  return out.sort((a, b) => b.weight - a.weight || a.kind.localeCompare(b.kind));
}

export function pipelineCounts(workspaces: Workspace[]): Record<Stage, number> {
  const counts = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>;
  for (const w of workspaces) counts[crmOf(w).stage]++;
  return counts;
}

/** Workspace facts the contact smart lists read (all from real activity). */
export function workspaceFacts(ws: Workspace, hasCriteria: boolean, now: number) {
  const sig = clientSignals(ws, { now, hasProfile: hasCriteria });
  const n = (k: Signal["kind"]) => Number(sig.find((s) => s.kind === k)?.text.match(/^\d+/)?.[0] ?? 0);
  const times = [
    ...ws.sharedHomes.map((h) => h.at),
    ...ws.sharedHomes.flatMap((h) => h.comments.map((c) => c.at)),
    ...ws.tours.map((t) => t.at),
  ];
  return {
    unanswered: n("unanswered_message"),
    tourRequests: n("tour_request"),
    hasCriteria,
    lastActivityAt: times.length ? Math.max(...times) : null,
  };
}
