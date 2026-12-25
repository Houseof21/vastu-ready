import { GET as lookup } from "../property-lookup/route";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The proxy enforces Pro/Team/Brokerage when billing is enabled. Same verified
// evidence engine as basic lookup; no separate inference or ungrounded AI score.
export async function GET(req: Request) { return lookup(req); }
