import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const Body = z.union([
  z.object({ kind: z.literal("web"), endpoint: z.string().url().startsWith("https://").max(2000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) }),
  z.object({ kind: z.literal("fcm"), token: z.string().min(10).max(4096), platform: z.enum(["ios", "android"]) }),
]);

/** Register this device for push (signed-in user only; stored under their own id by RLS). */
export async function POST(req: NextRequest) {
  const sb = await getServerSupabase();
  if (!sb) return NextResponse.json({ error: "Accounts aren't configured." }, { status: 503 });
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid subscription." }, { status: 400 });
  const b = parsed.data;
  const row: Record<string, string> =
    b.kind === "web"
      ? { user_id: u.user.id, kind: "web", endpoint: b.endpoint, p256dh: b.keys.p256dh, auth: b.keys.auth, platform: "web" }
      : { user_id: u.user.id, kind: "fcm", token: b.token, platform: b.platform };
  // Re-registering the same device replaces the earlier row.
  if (b.kind === "web") await sb.from("push_subscriptions").delete().eq("endpoint", b.endpoint);
  else await sb.from("push_subscriptions").delete().eq("token", b.token);
  const { error } = await sb.from("push_subscriptions").insert(row);
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const sb = await getServerSupabase();
  if (!sb) return NextResponse.json({ ok: true });
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { endpoint?: string; token?: string };
  const q = sb.from("push_subscriptions").delete().eq("user_id", u.user.id);
  const { error } = body.endpoint ? await q.eq("endpoint", body.endpoint) : body.token ? await q.eq("token", body.token) : await q;
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true });
}
