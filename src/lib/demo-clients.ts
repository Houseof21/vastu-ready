import { newWorkspace, type Workspace } from "@/domain/workspace";
import { emptySavedSearch, type SavedSearch } from "@/domain/search";
import { CRITERIA_SCHEMA_VERSION, type SearchCriteria } from "@/domain/criteria";

/**
 * Fictional demo clients + search profiles so the agent dashboard, verification
 * queue and Radar are reviewable without real data. Names are labeled fictional.
 */
const crit = (rules: SearchCriteria["rules"], vastuEnabled = false): SearchCriteria => ({
  schemaVersion: CRITERIA_SCHEMA_VERSION,
  vastuEnabled,
  rules,
  activityWindowHours: null,
});

export function seedDemoClients(realtorName: string): { workspaces: Workspace[]; searches: SavedSearch[] } {
  const t = Date.now().toString(36);
  const a = newWorkspace(`ws-demoA-${t}`, "Demo client · Rivera household (fictional)", realtorName);
  const b = newWorkspace(`ws-demoB-${t}`, "Demo client · Chen household (fictional)", realtorName);
  const now = Date.now();
  a.tasks = [{ id: "ka", title: "Send pre-approval letter", done: false, by: "realtor", at: now - 3_600_000 }];
  b.tours = [{ id: "tb", propertyId: "p-birchwood", by: "client", proposedFor: nextSaturdayAt10(), status: "proposed", note: "Saturday?", at: now - 1_800_000 }];
  b.sharedHomes = [{ propertyId: "p-birchwood", addedBy: "client", at: now - 7_200_000, comments: [{ id: "cb", by: "client", authorName: "Chen household", text: "Is there really no step at the front door?", at: now - 600_000 }], reactions: { client: "love" } }];

  const sa: SavedSearch = {
    ...emptySavedSearch(`ss-demoA-${t}`),
    name: "Rivera — main-level living",
    workspaceId: a.id,
    notify: "daily",
    updatedBy: "agent",
    criteria: crit([
      { id: "a1", field: "price", mode: "required", test: { kind: "range", max: 1_200_000 } },
      { id: "a2", field: "beds", mode: "required", test: { kind: "range", min: 4 } },
      { id: "a3", field: "primaryLevel", mode: "required", test: { kind: "oneOf", values: ["main"] } },
      { id: "a4", field: "bedroomsMain", mode: "required", test: { kind: "range", min: 2 } },
      { id: "a5", field: "officeMain", mode: "preferred", test: { kind: "bool" }, weight: 3 },
    ]),
  };
  const sb: SavedSearch = {
    ...emptySavedSearch(`ss-demoB-${t}`),
    name: "Chen — east/north facing, step-free",
    workspaceId: b.id,
    notify: "daily",
    updatedBy: "buyer",
    criteria: crit(
      [
        { id: "b1", field: "price", mode: "required", test: { kind: "range", max: 1_000_000 } },
        { id: "b2", field: "facing", mode: "required", test: { kind: "oneOf", values: ["E", "N", "NE"] } },
        { id: "b3", field: "stepFreeEntry", mode: "required", test: { kind: "bool" } },
        { id: "b4", field: "privatePool", mode: "avoid", test: { kind: "bool" } },
      ],
      true,
    ),
  };
  return { workspaces: [a, b], searches: [sa, sb] };
}

/** "Saturday 10:00" in the visitor's local time, as a datetime-local string. */
function nextSaturdayAt10(from = new Date()): string {
  const d = new Date(from);
  d.setDate(d.getDate() + (((6 - d.getDay() + 7) % 7) || 7));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T10:00`;
}
