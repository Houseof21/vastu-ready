import type { Workspace } from "./workspace";
import type { SavedSearch } from "./search";
import { criteriaOf, type SearchCriteria } from "./criteria";
import { crmOf, type Stage } from "./crm";

/**
 * Pure plan for copying a user's local (per-user JSONB) clients into the shared
 * team tables. Nothing is deleted locally; the plan is previewed before running.
 * Private notes go ONLY to agent_notes (agent-side RLS).
 */
export type ClientPlan = {
  workspaceId: string;
  name: string;
  stage: Stage;
  criteria: SearchCriteria | null;
  notes: string[];
  searchName: string | null;
};

export function planTeamMigration(workspaces: Workspace[], searches: SavedSearch[]): ClientPlan[] {
  return workspaces.map((w) => {
    const s = searches.find((x) => x.workspaceId === w.id) ?? null;
    return {
      workspaceId: w.id,
      name: w.clientName.slice(0, 120),
      stage: crmOf(w).stage,
      criteria: s ? criteriaOf(s) : null,
      notes: w.realtorPrivateNotes.map((n) => n.text.slice(0, 5000)),
      searchName: s?.name ?? null,
    };
  });
}
