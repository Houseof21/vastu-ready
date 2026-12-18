"use client";

import { getBrowserSupabase } from "@/lib/supabase/client";
import { sanitizeCriteria, type SearchCriteria } from "@/domain/criteria";
import type { Stage } from "@/domain/crm";
import type { PassReason } from "@/domain/feedback";

/**
 * Shared client workspace data (Supabase, RLS as the signed-in user). The database
 * decides visibility: clients never receive notes/tasks rows. Criteria read from
 * the database are sanitized before use.
 */

export type SharedClientRow = { id: string; org_id: string; display_name: string; stage: Stage; assigned_agent_id: string | null; updated_at: string };
export type SharedClient = {
  client: SharedClientRow;
  role: "agent" | "member";
  me: string;
  profile: { version: number; criteria: SearchCriteria; updated_by: string | null; updated_at: string } | null;
  history: { version: number; updated_by: string | null; updated_at: string }[];
  homes: { property_id: string; added_by: string | null; added_at: string }[];
  comments: { id: string; property_id: string; author_id: string; body: string; created_at: string }[];
  reactions: { property_id: string; user_id: string; reaction: "love" | "like" | "pass"; pass_reasons: PassReason[] }[];
  tours: { id: string; property_id: string; requested_by: string; proposed_for: string | null; status: string; note: string | null }[];
  tasks: { id: string; title: string; done: boolean }[];
  notes: { id: string; body: string; created_at: string }[];
  members: { user_id: string; role: string }[];
};

async function sbUser() {
  const sb = getBrowserSupabase();
  if (!sb) return { sb: null, uid: null as string | null };
  const { data } = await sb.auth.getUser();
  return { sb, uid: data.user?.id ?? null };
}

export async function teamAvailable(): Promise<boolean> {
  const { sb, uid } = await sbUser();
  return !!sb && !!uid;
}

export async function listSharedClients(): Promise<SharedClientRow[] | { error: string }> {
  const { sb, uid } = await sbUser();
  if (!sb || !uid) return { error: "unavailable" };
  const { data, error } = await sb.from("clients").select("id,org_id,display_name,stage,assigned_agent_id,updated_at").order("updated_at", { ascending: false }).limit(500);
  return error ? { error: error.message } : ((data ?? []) as SharedClientRow[]);
}

export async function createSharedClient(orgId: string, name: string): Promise<{ id?: string; error?: string }> {
  const { sb } = await sbUser();
  if (!sb) return { error: "Accounts aren't configured." };
  const { data, error } = await sb.rpc("create_client_with_profile", { p_org: orgId, p_name: name, p_criteria: null, p_stage: "lead" });
  return error ? { error: error.message } : { id: data as string };
}

export async function loadSharedClient(id: string): Promise<SharedClient | { error: string }> {
  const { sb, uid } = await sbUser();
  if (!sb || !uid) return { error: "Sign in with accounts configured to open shared clients." };
  const [{ data: client }, { data: role }] = await Promise.all([
    sb.from("clients").select("id,org_id,display_name,stage,assigned_agent_id,updated_at").eq("id", id).maybeSingle(),
    sb.rpc("my_client_role", { cid: id }),
  ]);
  if (!client || !role) return { error: "Client not found, or you don't have access." };
  const agent = role === "agent";
  const q = <T,>(p: PromiseLike<{ data: T[] | null }>) => p.then((r) => r.data ?? []);
  const [profiles, homes, comments, reactions, tours, tasks, notes, members] = await Promise.all([
    q(sb.from("client_profiles").select("version,criteria,updated_by,updated_at").eq("client_id", id).order("version", { ascending: false }).limit(50)),
    q(sb.from("client_homes").select("property_id,added_by,added_at").eq("client_id", id).order("added_at", { ascending: false })),
    q(sb.from("client_comments").select("id,property_id,author_id,body,created_at").eq("client_id", id).order("created_at")),
    q(sb.from("client_reactions").select("property_id,user_id,reaction,pass_reasons").eq("client_id", id)),
    q(sb.from("client_tours").select("id,property_id,requested_by,proposed_for,status,note").eq("client_id", id).order("created_at", { ascending: false })),
    agent ? q(sb.from("client_tasks").select("id,title,done").eq("client_id", id).order("created_at")) : Promise.resolve([]),
    agent ? q(sb.from("agent_notes").select("id,body,created_at").eq("client_id", id).order("created_at", { ascending: false })) : Promise.resolve([]),
    q(sb.from("client_members").select("user_id,role").eq("client_id", id)),
  ]);
  const ps = profiles as { version: number; criteria: unknown; updated_by: string | null; updated_at: string }[];
  return {
    client: client as SharedClientRow,
    role: agent ? "agent" : "member",
    me: uid,
    profile: ps[0] ? { ...ps[0], criteria: sanitizeCriteria(ps[0].criteria) } : null,
    history: ps.map(({ version, updated_by, updated_at }) => ({ version, updated_by, updated_at })),
    homes: homes as SharedClient["homes"],
    comments: comments as SharedClient["comments"],
    reactions: reactions as SharedClient["reactions"],
    tours: tours as SharedClient["tours"],
    tasks: tasks as SharedClient["tasks"],
    notes: notes as SharedClient["notes"],
    members: members as SharedClient["members"],
  };
}

type R = Promise<string | null>;
const err = (e: { message: string } | null) => (e ? e.message : null);

export async function saveProfileRevision(clientId: string, criteria: SearchCriteria, nextVersion: number): R {
  const { sb, uid } = await sbUser();
  if (!sb || !uid) return "Not signed in.";
  const { error } = await sb.from("client_profiles").insert({ client_id: clientId, version: nextVersion, criteria, updated_by: uid });
  return error?.code === "23505" ? "Someone else saved a newer version — reload and try again." : err(error);
}
export async function setStage(clientId: string, stage: Stage): R {
  const { sb } = await sbUser();
  return sb ? err((await sb.from("clients").update({ stage, updated_at: new Date().toISOString() }).eq("id", clientId)).error) : "Not configured.";
}
export async function shareHome(clientId: string, propertyId: string): R {
  const { sb, uid } = await sbUser();
  if (!sb || !uid) return "Not signed in.";
  const { error } = await sb.from("client_homes").insert({ client_id: clientId, property_id: propertyId, added_by: uid });
  return error?.code === "23505" ? "Already shared." : err(error);
}
export async function addComment(clientId: string, propertyId: string, body: string): R {
  const { sb, uid } = await sbUser();
  return sb && uid ? err((await sb.from("client_comments").insert({ client_id: clientId, property_id: propertyId, author_id: uid, body: body.slice(0, 2000) })).error) : "Not signed in.";
}
export async function react(clientId: string, propertyId: string, reaction: "love" | "like" | "pass", reasons: PassReason[] = []): R {
  const { sb, uid } = await sbUser();
  return sb && uid
    ? err((await sb.from("client_reactions").upsert({ client_id: clientId, property_id: propertyId, user_id: uid, reaction, pass_reasons: reaction === "pass" ? reasons : [], updated_at: new Date().toISOString() }, { onConflict: "client_id,property_id,user_id" })).error)
    : "Not signed in.";
}
export async function requestTour(clientId: string, propertyId: string, proposedFor: string | null, note: string): R {
  const { sb, uid } = await sbUser();
  return sb && uid ? err((await sb.from("client_tours").insert({ client_id: clientId, property_id: propertyId, requested_by: uid, proposed_for: proposedFor, note: note.slice(0, 500) || null })).error) : "Not signed in.";
}
export async function setTourStatus(tourId: string, status: "confirmed" | "completed" | "cancelled"): R {
  const { sb } = await sbUser();
  return sb ? err((await sb.from("client_tours").update({ status }).eq("id", tourId)).error) : "Not configured.";
}
export async function addTask(clientId: string, title: string): R {
  const { sb, uid } = await sbUser();
  return sb && uid ? err((await sb.from("client_tasks").insert({ client_id: clientId, title: title.slice(0, 300), created_by: uid })).error) : "Not signed in.";
}
export async function toggleTask(id: string, done: boolean): R {
  const { sb } = await sbUser();
  return sb ? err((await sb.from("client_tasks").update({ done }).eq("id", id)).error) : "Not configured.";
}
export async function addNote(clientId: string, body: string): R {
  const { sb, uid } = await sbUser();
  return sb && uid ? err((await sb.from("agent_notes").insert({ client_id: clientId, author_id: uid, body: body.slice(0, 5000) })).error) : "Not signed in.";
}
export async function createClientInvite(clientId: string, role: "buyer" | "household"): Promise<{ token?: string; error?: string }> {
  const { sb } = await sbUser();
  if (!sb) return { error: "Not configured." };
  const { data, error } = await sb.rpc("create_invite", { p_org: null, p_client: clientId, p_role: role, p_days: 7 });
  return error ? { error: error.message } : { token: data as string };
}
