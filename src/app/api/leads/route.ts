import { NextResponse, type NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { CONSENT_TEXT, LeadInput, makeRateLimiter } from "@/domain/leads";

export const dynamic = "force-dynamic";

const limiter = makeRateLimiter(5, 10 * 60_000);

/**
 * Public lead capture for an agent's page. Requires explicit consent; validates
 * and length-limits every field; honeypot + per-IP rate limit; stores only a
 * hash of the IP. Never reports success unless the lead was actually stored.
 */
export async function POST(req: NextRequest) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const ipHash = createHash("sha256").update(`${ip}|${process.env.CRON_SECRET ?? "vr"}`).digest("hex").slice(0, 32);
  if (!limiter(ipHash, Date.now())) return NextResponse.json({ ok: false, error: "Too many submissions — please try again later." }, { status: 429 });

  const parsed = LeadInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "Please check the form: name, a valid email and consent are required." }, { status: 400 });

  const admin = getAdminSupabase();
  if (!admin) return NextResponse.json({ ok: false, error: "Lead capture isn't switched on yet — nothing was sent." }, { status: 503 });

  const { data: page } = await admin.from("agent_pages").select("user_id,enabled").eq("slug", parsed.data.slug).maybeSingle();
  const p = page as { user_id: string; enabled: boolean } | null;
  if (!p?.enabled) return NextResponse.json({ ok: false, error: "This agent page isn't accepting requests." }, { status: 404 });

  const { error } = await admin.from("leads").insert({
    agent_user_id: p.user_id,
    name: parsed.data.name,
    email: parsed.data.email.toLowerCase(),
    phone: parsed.data.phone || null,
    message: parsed.data.message || null,
    consent_contact: true,
    consent_text: CONSENT_TEXT,
    source: "agent_page",
    ip_hash: ipHash,
  });
  if (error) return NextResponse.json({ ok: false, error: "Couldn't save your request. Please try again." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
