/**
 * Shared client–realtor workspace. Both parties can add homes, comment, react,
 * compare, and coordinate tours. Realtor private notes are NEVER visible to the
 * client — `clientView` strips them, and the client UI only ever reads through it.
 */

export type WorkspaceActor = "realtor" | "client";

export type Reaction = "love" | "like" | "pass";

export const REACTION_LABEL: Record<Reaction, string> = {
  love: "Love it",
  like: "Interested",
  pass: "Pass",
};

export type WorkspaceComment = {
  id: string;
  by: WorkspaceActor;
  authorName: string;
  text: string;
  at: number;
};

export type SharedHome = {
  propertyId: string;
  addedBy: WorkspaceActor;
  at: number;
  comments: WorkspaceComment[];
  reactions: Partial<Record<WorkspaceActor, Reaction>>;
  /** Why a party passed (structured, optional) — feeds criteria suggestions. */
  passReasons?: Partial<Record<WorkspaceActor, import("./feedback").PassReason[]>>;

  // ---- v2 shared workspace fields (see shared-workspace.ts). Optional so older
  // stored workspaces still load; normalizeWorkspace fills them in. ----
  /** Participant id who added it ("agent", "buyer", "hh:<id>"). */
  addedById?: string;
  source?: import("./shared-workspace").HomeSource;
  /** Optional reason/note given when the home was added. */
  note?: string;
  /** A home found outside the app: user-typed facts and a reference link only. */
  external?: import("./shared-workspace").ExternalListing;
  ratings?: Record<string, import("./shared-workspace").Rating>;
  decisions?: Record<string, import("./shared-workspace").Decision>;
  reasons?: Record<string, import("./feedback").PassReason[]>;
  thread?: import("./shared-workspace").ThreadComment[];
  archivedAt?: number;
  lastActivityAt?: number;
};

export type TourStatus = "proposed" | "confirmed" | "completed";

export const TOUR_STATUS_LABEL: Record<TourStatus, string> = {
  proposed: "Proposed",
  confirmed: "Confirmed",
  completed: "Completed",
};

export type Tour = {
  id: string;
  propertyId: string;
  by: WorkspaceActor;
  proposedFor: string; // ISO date/time the tour is proposed for
  status: TourStatus;
  note?: string;
  at: number;
  // ---- v2 (shared-workspace.ts): requested/suggested are never "scheduled". ----
  v2Status?: import("./shared-workspace").TourStatusV2;
  requestedById?: string;
  /** Free text from the requester ("Sat morning") — not an appointment. */
  preferredTimes?: string;
  /** Only set once the agent confirms a real appointment. */
  scheduledFor?: string;
  history?: import("./shared-workspace").TourHistoryEntry[];
};

export type WorkspaceTask = {
  id: string;
  title: string;
  done: boolean;
  by: WorkspaceActor;
  at: number;
};

export type PrivateNote = {
  id: string;
  text: string;
  at: number;
};

export type Workspace = {
  id: string;
  clientName: string;
  realtorName: string;
  sharedHomes: SharedHome[];
  tours: Tour[];
  tasks: WorkspaceTask[];
  /** Realtor-only — stripped by clientView, never sent to a client surface. */
  realtorPrivateNotes: PrivateNote[];
  /** Co-buyer household profiles + agreed shared requirements (optional). */
  household?: import("./household").Household;
  /** Agent pipeline record (stage, consent, history). Agent-only. */
  crm?: import("./crm").CrmRecord;
  /** Agent-entered transaction checklist (dates only from real documents). Agent-only. */
  transaction?: import("./transaction").Transaction;
  createdAt: number;
  // ---- v2 shared workspace ----
  modelVersion?: number;
  /** Explicit participant list (live accounts); otherwise derived from household. */
  participants?: import("./shared-workspace").Participant[];
  events?: import("./shared-workspace").WorkspaceEvent[];
  readState?: Record<string, import("./shared-workspace").ReadState>;
  notifyPrefs?: Record<string, import("./shared-workspace").NotifyPrefs>;
  /** Agent-only per-home assessment. Stripped by clientView. */
  privateAssessments?: Record<string, import("./shared-workspace").PrivateAssessment>;
};

export type ClientWorkspaceView = Omit<Workspace, "realtorPrivateNotes" | "crm" | "transaction" | "privateAssessments">;

export function newWorkspace(id: string, clientName: string, realtorName: string): Workspace {
  return {
    id,
    clientName,
    realtorName,
    sharedHomes: [],
    tours: [],
    tasks: [],
    realtorPrivateNotes: [],
    createdAt: Date.now(),
  };
}

/** The ONLY shape a client surface may read. Private notes are removed. */
export function clientView(ws: Workspace): ClientWorkspaceView {
  // Exclude realtorPrivateNotes by destructuring it out.
  // Exclude agent-only data: private notes and the pipeline/CRM record.
  const { realtorPrivateNotes: _private, crm: _crm, transaction: _tx, privateAssessments: _pa, ...rest } = ws;
  void _private;
  void _pa;
  void _crm;
  void _tx;
  return rest;
}
