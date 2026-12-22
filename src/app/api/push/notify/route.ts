import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";
import { notifyWorkspace } from "@/lib/push-server";

export const dynamic = "force-dynamic";

/**
 * Nudge after a workspace action. The caller only names the workspace; the server
 * checks access as that user and pushes about events the user actually created
 * (from the trigger-written activity log), so nothing in the request is trusted.
 */
export async function POST(req: NextRequest) {
  const sb = await getServerSupabase();
  if (!sb) return NextResponse.json({ sent: 0 });
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const parsed = z.object({ clientId: z.string().uuid() }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { data: role } = await sb.rpc("my_client_role", { cid: parsed.data.clientId });
  if (!role) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const r = await notifyWorkspace(parsed.data.clientId, u.user.id);
  return NextResponse.json(r);
}
