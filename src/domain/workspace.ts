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
};

export type ClientWorkspaceView = Omit<Workspace, "realtorPrivateNotes" | "crm" | "transaction">;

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
  const { realtorPrivateNotes: _private, crm: _crm, transaction: _tx, ...rest } = ws;
  void _private;
  void _crm;
  void _tx;
  return rest;
}
