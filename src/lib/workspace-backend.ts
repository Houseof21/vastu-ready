"use client";

/**
 * One action interface for the shared workspace UI, with two implementations:
 *  - demo: applies the pure reducers in domain/shared-workspace.ts to the workspace
 *    stored in this browser (clearly labelled demo; nothing leaves the device);
 *  - live: writes to Supabase as the signed-in user. RLS and triggers decide what is
 *    allowed and record activity; the UI then reloads from the database.
 * Every action resolves to an error message or null.
 */
import { getBrowserSupabase } from "@/lib/supabase/client";
import type { Workspace } from "@/domain/workspace";
import type { PassReason } from "@/domain/feedback";
import {
  addComment,
  addHome,
  archiveHome,
  cancelTour,
  completeTour,
  decide,
  deleteComment,
  editComment,
  markRead,
  rate,
  requestTour,
  scheduleTour,
  setNotifyPrefs,
  setPrivateAssessment,
  externalKey,
  safeExternalUrl,
  type AddHomeInput,
  type Decision,
  type NotifyPrefs,
  type Rating,
} from "@/domain/shared-workspace";
import { liveToWorkspace, type LiveRows } from "@/domain/live-workspace";
import { nudgeWorkspace } from "@/lib/push-client";

export type ActionResult = Promise<string | null>;

export interface WorkspaceBackend {
  mode: "demo" | "live";
  addHome(input: AddHomeInput): Promise<{ error?: string; propertyId?: string; status?: "added" | "existing" }>;
  rate(propertyId: string, value: Rating | null): ActionResult;
  decide(propertyId: string, d: Decision | null, reasons?: PassReason[]): ActionResult;
  comment(propertyId: string, text: string, parentId?: string): ActionResult;
  editComment(propertyId: string, id: string, text: string): ActionResult;
  deleteComment(propertyId: string, id: string): ActionResult;
  requestTour(propertyId: string, preferredTimes?: string): ActionResult;
  scheduleTour(tourId: string, scheduledFor: string, note?: string): ActionResult;
  cancelTour(tourId: string, note?: string): ActionResult;
  completeTour(tourId: string): ActionResult;
  archive(propertyId: string, archived: boolean): ActionResult;
  markRead(scope: string | "all"): ActionResult;
  setPrefs(p: Partial<NotifyPrefs>): ActionResult;
  assess(propertyId: string, a: { rating?: Rating; note?: string }): ActionResult;
}

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function demoBackend(workspaceId: string, pid: string, update: (id: string, fn: (w: Workspace) => Workspace) => void): WorkspaceBackend {
  const run = async (fn: (w: Workspace, now: number) => Workspace): ActionResult => {
    let error: string | null = null;
    update(workspaceId, (w) => {
      try {
        return fn(w, Date.now());
      } catch (e) {
        error = e instanceof Error ? e.message : "Something went wrong";
        return w;
      }
    });
    return error;
  };
  return {
    mode: "demo",
    async addHome(input) {
      let out: { error?: string; propertyId?: string; status?: "added" | "existing" } = {};
      update(workspaceId, (w) => {
        try {
          const r = addHome(w, pid, input, Date.now());
          out = { propertyId: r.propertyId, status: r.status };
          return r.ws;
        } catch (e) {
          out = { error: e instanceof Error ? e.message : "Couldn't add that home" };
          return w;
        }
      });
      return out;
    },
    rate: (p, v) => run((w, t) => rate(w, pid, p, v, t)),
    decide: (p, d, rs) => run((w, t) => decide(w, pid, p, d, t, rs)),
    comment: (p, text, parent) => run((w, t) => addComment(w, pid, p, text, t, uid(), parent)),
    editComment: (p, id, text) => run((w, t) => editComment(w, pid, p, id, text, t)),
    deleteComment: (p, id) => run((w, t) => deleteComment(w, pid, p, id, t)),
    requestTour: (p, pref) => run((w, t) => requestTour(w, pid, p, t, uid(), pref)),
    scheduleTour: (id, when, note) => run((w, t) => scheduleTour(w, pid, id, when, t, note)),
    cancelTour: (id, note) => run((w, t) => cancelTour(w, pid, id, t, note)),
    completeTour: (id) => run((w, t) => completeTour(w, pid, id, t)),
    archive: (p, a) => run((w, t) => archiveHome(w, pid, p, a, t)),
    markRead: (scope) => run((w, t) => markRead(w, pid, scope, t)),
    setPrefs: (prefs) => run((w) => setNotifyPrefs(w, pid, prefs)),
    assess: (p, a) => run((w, t) => setPrivateAssessment(w, pid, p, a, t)),
  };
}

// ---------------------------------------------------------------------------
// Live (Supabase)
// ---------------------------------------------------------------------------

async function sb() {
  const client = getBrowserSupabase();
  if (!client) return { client: null, me: null as string | null };
  const { data } = await client.auth.getUser();
  return { client, me: data.user?.id ?? null };
}

const msg = (e: { message: string; code?: string } | null) =>
  !e ? null : e.code === "42501" || /row-level security/i.test(e.message) ? "You don't have permission to do that here." : e.message;

export async function loadLiveWorkspace(clientId: string): Promise<{ ws: Workspace; me: string } | { error: string }> {
  const { client: c, me } = await sb();
  if (!c || !me) return { error: "Sign in to open this shared workspace." };
  const [{ data: client }, { data: role }] = await Promise.all([
    c.from("clients").select("id,display_name").eq("id", clientId).maybeSingle(),
    c.rpc("my_client_role", { cid: clientId }),
  ]);
  if (!client || !role) return { error: "Workspace not found, or you don't have access." };
  const agent = role === "agent";
  const q = <T,>(p: PromiseLike<{ data: T[] | null }>) => p.then((r) => r.data ?? []);
  const [members, homes, ratings, reactions, comments, tours, tourEvents, events, reads, prefs, assessments] = await Promise.all([
    q(c.from("client_members").select("user_id,role").eq("client_id", clientId)),
    q(c.from("client_homes").select("property_id,added_by,added_at,source,note,external_address,external_url,archived_at,last_activity_at").eq("client_id", clientId)),
    q(c.from("client_ratings").select("property_id,user_id,rating").eq("client_id", clientId)),
    q(c.from("client_reactions").select("property_id,user_id,reaction,pass_reasons").eq("client_id", clientId)),
    q(c.from("client_comments").select("id,property_id,author_id,body,created_at,parent_id,edited_at,deleted_at").eq("client_id", clientId).order("created_at")),
    q(c.from("client_tours").select("id,property_id,requested_by,status,scheduled_for,preferred_times,created_at").eq("client_id", clientId)),
    q(c.from("client_tour_events").select("tour_id,by_user,to_status,scheduled_for,note,at").eq("client_id", clientId).order("id")),
    q(c.from("workspace_events").select("id,type,actor_id,property_id,ref_id,at").eq("client_id", clientId).order("at", { ascending: false }).limit(300)),
    q(c.from("notification_reads").select("scope,read_at").eq("client_id", clientId).eq("user_id", me)),
    q(c.from("notification_prefs").select("email,muted").eq("client_id", clientId).eq("user_id", me)),
    agent ? q(c.from("client_home_assessments").select("property_id,rating,note,updated_at").eq("client_id", clientId)) : Promise.resolve([]),
  ]);
  const rows: LiveRows = {
    client: client as LiveRows["client"],
    me,
    myRole: agent ? "agent" : "member",
    members: members as LiveRows["members"],
    homes: homes as LiveRows["homes"],
    ratings: ratings as LiveRows["ratings"],
    reactions: reactions as LiveRows["reactions"],
    comments: comments as LiveRows["comments"],
    tours: tours as LiveRows["tours"],
    tourEvents: tourEvents as LiveRows["tourEvents"],
    events: events as LiveRows["events"],
    reads: reads as LiveRows["reads"],
    prefs: (prefs as { email: boolean; muted: string[] }[])[0] ?? null,
    assessments: assessments as LiveRows["assessments"],
  };
  const { ws, me: pid } = liveToWorkspace(rows);
  return { ws, me: pid };
}

export function liveBackend(clientId: string, isAgentSide: boolean, reload: () => void): WorkspaceBackend {
  const act = async (fn: (c: NonNullable<ReturnType<typeof getBrowserSupabase>>, me: string) => PromiseLike<{ error: { message: string; code?: string } | null }>): ActionResult => {
    const { client, me } = await sb();
    if (!client || !me) return "Sign in again to continue.";
    const { error } = await fn(client, me);
    if (!error) {
      reload();
      nudgeWorkspace(clientId);
    }
    return msg(error);
  };
  const now = () => new Date().toISOString();
  return {
    mode: "live",
    async addHome(input) {
      const { client, me } = await sb();
      if (!client || !me) return { error: "Sign in again to continue." };
      const propertyId =
        input.kind === "catalog" ? input.propertyId : input.matchedPropertyId ?? externalKey(input.listing.address);
      const { data: existing } = await client.from("client_homes").select("property_id").eq("client_id", clientId).eq("property_id", propertyId).maybeSingle();
      if (existing) return { propertyId, status: "existing" };
      const row: Record<string, unknown> = {
        client_id: clientId,
        property_id: propertyId,
        added_by: me,
        source: isAgentSide ? (input.kind === "catalog" && input.source === "system" ? "system" : "agent") : "buyer",
        note: input.note?.trim().slice(0, 500) || null,
      };
      if (input.kind === "external") {
        row.external_address = input.listing.address.trim().slice(0, 300);
        row.external_url = safeExternalUrl(input.listing.url)?.slice(0, 1000) ?? null;
      }
      const { error } = await client.from("client_homes").insert(row);
      if (error?.code === "23505") return { propertyId, status: "existing" };
      if (error) return { error: msg(error) ?? "Couldn't add that home" };
      reload();
      nudgeWorkspace(clientId);
      return { propertyId, status: "added" };
    },
    rate: (p, v) =>
      act((c, me) =>
        v === null
          ? c.from("client_ratings").delete().eq("client_id", clientId).eq("property_id", p).eq("user_id", me)
          : c.from("client_ratings").upsert({ client_id: clientId, property_id: p, user_id: me, rating: v, updated_at: now() }, { onConflict: "client_id,property_id,user_id" }),
      ),
    decide: (p, d, rs = []) =>
      act((c, me) =>
        d === null
          ? c.from("client_reactions").delete().eq("client_id", clientId).eq("property_id", p).eq("user_id", me)
          : c.from("client_reactions").upsert(
              { client_id: clientId, property_id: p, user_id: me, reaction: d, pass_reasons: d === "pass" ? rs : [], updated_at: now() },
              { onConflict: "client_id,property_id,user_id" },
            ),
      ),
    comment: (p, text, parent) =>
      act((c, me) => c.from("client_comments").insert({ client_id: clientId, property_id: p, author_id: me, body: text.trim().slice(0, 2000), parent_id: parent ?? null })),
    editComment: (_p, id, text) => act((c) => c.from("client_comments").update({ body: text.trim().slice(0, 2000), edited_at: now() }).eq("id", id)),
    deleteComment: (_p, id) => act((c) => c.from("client_comments").update({ body: "", deleted_at: now() }).eq("id", id)),
    requestTour: (p, pref) =>
      act((c, me) =>
        c.from("client_tours").insert({ client_id: clientId, property_id: p, requested_by: me, status: isAgentSide ? "suggested" : "requested", preferred_times: pref?.trim().slice(0, 200) || null }),
      ),
    scheduleTour: (id, when) => act((c) => c.from("client_tours").update({ status: "scheduled", scheduled_for: new Date(when).toISOString() }).eq("id", id)),
    cancelTour: (id, note) => act((c) => c.rpc("cancel_tour", { p_tour: id, p_note: note ?? null })),
    completeTour: (id) => act((c) => c.from("client_tours").update({ status: "completed" }).eq("id", id)),
    archive: (p, a) => act((c) => c.from("client_homes").update({ archived_at: a ? now() : null }).eq("client_id", clientId).eq("property_id", p)),
    markRead: (scope) =>
      act((c, me) => c.from("notification_reads").upsert({ user_id: me, client_id: clientId, scope, read_at: now() }, { onConflict: "user_id,client_id,scope" })),
    setPrefs: (p) =>
      act((c, me) => c.from("notification_prefs").upsert({ user_id: me, client_id: clientId, ...(p.email !== undefined ? { email: p.email } : {}), ...(p.muted ? { muted: p.muted } : {}) }, { onConflict: "user_id,client_id" })),
    assess: (p, a) =>
      act((c, me) =>
        c.from("client_home_assessments").upsert(
          { client_id: clientId, property_id: p, rating: a.rating ?? null, note: a.note?.trim().slice(0, 2000) || null, updated_by: me, updated_at: now() },
          { onConflict: "client_id,property_id" },
        ),
      ),
  };
}
