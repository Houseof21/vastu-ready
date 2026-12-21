/**
 * Maps Supabase rows (RLS-filtered for the signed-in user) into the same v2
 * Workspace shape the demo uses, so one UI serves both. Pure and tested.
 *
 * Identity: everyone on the agent side (assigned agent, org owner/admin) appears as
 * the participant "agent"; client members appear as "buyer" (first) and "hh:<uid>".
 * No names are invented: members are labelled from the client's display name or
 * "Household member N", and the signed-in user is always "You".
 */
import type { Workspace, SharedHome, Tour } from "./workspace";
import type { PassReason } from "./feedback";
import {
  AGENT_ID,
  PRIMARY_BUYER_ID,
  WORKSPACE_MODEL_VERSION,
  type Decision,
  type EventType,
  type Participant,
  type Rating,
  type TourStatusV2,
  type HomeSource,
} from "./shared-workspace";

export type LiveRows = {
  client: { id: string; display_name: string };
  me: string;
  myRole: "agent" | "member";
  members: { user_id: string; role: string }[];
  homes: {
    property_id: string;
    added_by: string | null;
    added_at: string;
    source: HomeSource;
    note: string | null;
    external_address: string | null;
    external_url: string | null;
    archived_at: string | null;
    last_activity_at: string;
  }[];
  ratings: { property_id: string; user_id: string; rating: number }[];
  reactions: { property_id: string; user_id: string; reaction: string; pass_reasons: PassReason[] }[];
  comments: { id: string; property_id: string; author_id: string; body: string; created_at: string; parent_id: string | null; edited_at: string | null; deleted_at: string | null }[];
  tours: { id: string; property_id: string; requested_by: string; status: string; scheduled_for: string | null; preferred_times: string | null; created_at: string }[];
  tourEvents: { tour_id: string; by_user: string | null; to_status: string; scheduled_for: string | null; note: string | null; at: string }[];
  events: { id: string; type: string; actor_id: string | null; property_id: string | null; ref_id: string | null; at: string }[];
  reads: { scope: string; read_at: string }[];
  prefs: { email: boolean; muted: string[] } | null;
  assessments: { property_id: string; rating: number | null; note: string | null; updated_at: string }[];
};

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : 0);
const LEGACY: Record<string, Decision> = { love: "shortlist", like: "interested", pass: "pass", interested: "interested", shortlist: "shortlist" };
const TOUR: Record<string, TourStatusV2> = {
  requested: "requested",
  suggested: "suggested",
  scheduled: "scheduled",
  confirmed: "scheduled",
  completed: "completed",
  cancelled: "cancelled",
};
const isoLocal = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 16) : undefined);

export function liveToWorkspace(r: LiveRows): { ws: Workspace; me: string; pidOf: (uid: string | null) => string } {
  const memberIds = [...r.members].sort((a, b) => (a.role === "buyer" ? 0 : 1) - (b.role === "buyer" ? 0 : 1) || a.user_id.localeCompare(b.user_id)).map((m) => m.user_id);
  const pidOf = (uid: string | null): string => {
    if (!uid) return AGENT_ID;
    const i = memberIds.indexOf(uid);
    if (i === 0) return PRIMARY_BUYER_ID;
    if (i > 0) return `hh:${uid}`;
    return AGENT_ID;
  };
  const me = r.myRole === "agent" ? AGENT_ID : pidOf(r.me);
  const participants: Participant[] = [
    { id: AGENT_ID, name: me === AGENT_ID ? "You" : "Your agent", role: "agent" },
    ...memberIds.map((uid, i) => ({
      id: pidOf(uid),
      name: uid === r.me ? "You" : i === 0 ? r.client.display_name : `Household member ${i + 1}`,
      role: "buyer" as const,
    })),
  ];
  if (!memberIds.length) participants.push({ id: PRIMARY_BUYER_ID, name: r.client.display_name, role: "buyer" });

  const sharedHomes: SharedHome[] = r.homes.map((h) => {
    const ratings: Record<string, Rating> = {};
    for (const x of r.ratings) if (x.property_id === h.property_id && x.rating >= 1 && x.rating <= 5) ratings[pidOf(x.user_id)] = x.rating as Rating;
    const decisions: Record<string, Decision> = {};
    const reasons: Record<string, PassReason[]> = {};
    for (const x of r.reactions) {
      if (x.property_id !== h.property_id || !LEGACY[x.reaction]) continue;
      decisions[pidOf(x.user_id)] = LEGACY[x.reaction];
      if (x.reaction === "pass" && x.pass_reasons?.length) reasons[pidOf(x.user_id)] = x.pass_reasons;
    }
    const pid = pidOf(h.added_by);
    return {
      propertyId: h.property_id,
      addedBy: pid === AGENT_ID ? "realtor" : "client",
      addedById: pid,
      source: h.source,
      at: ms(h.added_at),
      note: h.note ?? undefined,
      external: h.external_address ? { address: h.external_address, url: h.external_url ?? undefined } : undefined,
      comments: [],
      reactions: {},
      ratings,
      decisions,
      reasons,
      thread: r.comments
        .filter((c) => c.property_id === h.property_id)
        .map((c) => ({
          id: c.id,
          authorId: pidOf(c.author_id),
          authorName: participants.find((p) => p.id === pidOf(c.author_id))?.name ?? "Someone",
          text: c.deleted_at ? "" : c.body,
          at: ms(c.created_at),
          parentId: c.parent_id ?? undefined,
          editedAt: c.edited_at ? ms(c.edited_at) : undefined,
          deletedAt: c.deleted_at ? ms(c.deleted_at) : undefined,
        })),
      archivedAt: h.archived_at ? ms(h.archived_at) : undefined,
      lastActivityAt: ms(h.last_activity_at),
    };
  });

  const tours: Tour[] = r.tours.map((t) => {
    const v2 = TOUR[t.status] ?? "requested";
    return {
      id: t.id,
      propertyId: t.property_id,
      by: pidOf(t.requested_by) === AGENT_ID ? "realtor" : "client",
      proposedFor: isoLocal(t.scheduled_for) ?? "",
      status: v2 === "scheduled" ? "confirmed" : v2 === "completed" ? "completed" : "proposed",
      at: ms(t.created_at),
      v2Status: v2,
      requestedById: pidOf(t.requested_by),
      preferredTimes: t.preferred_times ?? undefined,
      scheduledFor: isoLocal(t.scheduled_for),
      history: r.tourEvents
        .filter((e) => e.tour_id === t.id)
        .map((e) => ({ at: ms(e.at), byId: pidOf(e.by_user), to: TOUR[e.to_status] ?? "requested", scheduledFor: isoLocal(e.scheduled_for), note: e.note ?? undefined })),
    };
  });

  const homes: Record<string, number> = {};
  let all = 0;
  for (const x of r.reads) {
    if (x.scope === "all") all = ms(x.read_at);
    else homes[x.scope] = ms(x.read_at);
  }

  const ws: Workspace = {
    id: r.client.id,
    clientName: r.client.display_name,
    realtorName: "Your agent",
    sharedHomes,
    tours,
    tasks: [],
    realtorPrivateNotes: [],
    createdAt: 0,
    modelVersion: WORKSPACE_MODEL_VERSION,
    participants,
    events: r.events.map((e) => ({ id: e.id, type: e.type as EventType, actorId: pidOf(e.actor_id), propertyId: e.property_id ?? undefined, refId: e.ref_id ?? undefined, at: ms(e.at) })),
    readState: { [me]: { all, homes } },
    notifyPrefs: r.prefs ? { [me]: { email: r.prefs.email, muted: r.prefs.muted } } : undefined,
    privateAssessments:
      r.myRole === "agent"
        ? Object.fromEntries(r.assessments.map((a) => [a.property_id, { rating: (a.rating ?? undefined) as Rating | undefined, note: a.note ?? undefined, at: ms(a.updated_at) }]))
        : undefined,
  };
  return { ws, me, pidOf };
}
