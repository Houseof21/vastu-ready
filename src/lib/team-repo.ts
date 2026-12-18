"use client";

import { getBrowserSupabase } from "@/lib/supabase/client";
import type { ClientPlan } from "@/domain/team-migration";

/**
 * Browser data access for the shared team tables. Every call runs as the signed-in
 * user, so Postgres RLS decides what is visible/allowed. Returns null / an error
 * message when accounts aren't configured or the user is signed out.
 */

export type TeamInfo = {
  org: { id: string; name: string; seat_limit: number } | null;
  role: "owner" | "admin" | "agent" | null;
  members: { user_id: string; role: string; status: string }[];
  page: { slug: string; display_name: string; brokerage: string | null; bio: string | null; show_vastu: boolean; enabled: boolean } | null;
  userId: string;
};

async function client() {
  const sb = getBrowserSupabase();
  if (!sb) return { sb: null, user: null };
  const { data } = await sb.auth.getUser();
  return { sb, user: data.user };
}

export async function loadTeam(): Promise<TeamInfo | { error: string }> {
  const { sb, user } = await client();
  if (!sb) return { error: "Accounts aren't switched on yet (Supabase not configured)." };
  if (!user) return { error: "Sign in to manage your team." };
  const { data: mem } = await sb.from("memberships").select("org_id,role,status").eq("user_id", user.id).eq("status", "active").limit(1).maybeSingle();
  const m = mem as { org_id: string; role: TeamInfo["role"] } | null;
  let org: TeamInfo["org"] = null;
  let members: TeamInfo["members"] = [];
  if (m) {
    const [{ data: o }, { data: ms }] = await Promise.all([
      sb.from("organizations").select("id,name,seat_limit").eq("id", m.org_id).maybeSingle(),
      sb.from("memberships").select("user_id,role,status").eq("org_id", m.org_id),
    ]);
    org = o as TeamInfo["org"];
    members = (ms ?? []) as TeamInfo["members"];
  }
  const { data: page } = await sb.from("agent_pages").select("slug,display_name,brokerage,bio,show_vastu,enabled").eq("user_id", user.id).maybeSingle();
  return { org, role: m?.role ?? null, members, page: page as TeamInfo["page"], userId: user.id };
}

export async function createTeam(name: string): Promise<string | null> {
  const { sb } = await client();
  if (!sb) return "Accounts aren't configured.";
  const { error } = await sb.rpc("create_organization", { p_name: name, p_seat_limit: 1 });
  return error ? error.message : null;
}

export async function createOrgInvite(orgId: string, role: "agent" | "admin"): Promise<{ token?: string; error?: string }> {
  const { sb } = await client();
  if (!sb) return { error: "Accounts aren't configured." };
  const { data, error } = await sb.rpc("create_invite", { p_org: orgId, p_client: null, p_role: role, p_days: 7 });
  return error ? { error: error.message } : { token: data as string };
}

export async function acceptInvite(token: string): Promise<{ role?: string; error?: string }> {
  const { sb } = await client();
  if (!sb) return { error: "Accounts aren't configured." };
  const { data, error } = await sb.rpc("accept_invite", { p_token: token });
  return error ? { error: error.message } : { role: data as string };
}

export async function saveAgentPage(userId: string, p: NonNullable<TeamInfo["page"]>): Promise<string | null> {
  const { sb } = await client();
  if (!sb) return "Accounts aren't configured.";
  const { error } = await sb.from("agent_pages").upsert({ ...p, user_id: userId, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  return error ? error.message : null;
}

/** Copy local clients into the team (idempotency: caller records migrated ids). */
export async function runTeamMigration(orgId: string, plan: ClientPlan[]): Promise<{ done: string[]; errors: string[] }> {
  const { sb, user } = await client();
  const done: string[] = [];
  const errors: string[] = [];
  if (!sb || !user) return { done, errors: ["Sign in with accounts configured first."] };
  for (const c of plan) {
    const { data: cid, error } = await sb.rpc("create_client_with_profile", { p_org: orgId, p_name: c.name, p_criteria: c.criteria, p_stage: c.stage });
    if (error) {
      errors.push(`${c.name}: ${error.message}`);
      continue;
    }
    for (const body of c.notes) {
      const { error: ne } = await sb.from("agent_notes").insert({ client_id: cid, author_id: user.id, body });
      if (ne) errors.push(`${c.name} note: ${ne.message}`);
    }
    done.push(c.workspaceId);
  }
  return { done, errors };
}
